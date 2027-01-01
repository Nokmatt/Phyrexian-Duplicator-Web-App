import * as v from "valibot";
import type { Card } from "../domain/card.ts";
import { BORDERS, type CardFrame, ERAS, eraOf, type FrameSet } from "../domain/frame-era.ts";
import { scryfallIdentifier } from "./card-details.ts";
import { createClient, type LookupOptions } from "./scryfall.ts";

const API = "https://api.scryfall.com";
/** Jetons, objets de collection et jeux à part : leurs cadres ne servent pas de modèle. */
const LEFT_OUT = new Set([
  "token",
  "promo",
  "memorabilia",
  "minigame",
  "vanguard",
  "treasure_chest",
]);

const RawSet = v.object({
  code: v.pipe(v.string(), v.minLength(1)),
  name: v.string(),
  released_at: v.pipe(v.string(), v.isoDate()),
  set_type: v.string(),
  digital: v.boolean(),
  card_count: v.number(),
});
const RawFrame = v.object({
  frame: v.fallback(v.picklist(ERAS), "2015"),
  border_color: v.fallback(v.picklist(BORDERS), "black"),
  frame_effects: v.fallback(v.nullish(v.array(v.string()), []), []),
  full_art: v.fallback(v.nullish(v.boolean(), false), false),
});

/** Un seul appel par visite. Après une panne, le suivant recommence. */
let known: Promise<FrameSet[]> | null = null;

/** Les extensions imprimées, de la plus récente à la plus ancienne. Une panne lance une erreur. */
export async function readFrameSets(options: LookupOptions = {}): Promise<FrameSet[]> {
  const { data } = await createClient(options)(`${API}/sets`);
  const sets = data.flatMap((raw): FrameSet[] => {
    const parsed = v.safeParse(RawSet, raw);
    if (!parsed.success) return [];
    const { code, name, released_at: releasedAt, set_type, digital, card_count } = parsed.output;
    if (digital || card_count === 0 || LEFT_OUT.has(set_type)) return [];
    return [{ code: code.toUpperCase(), name, releasedAt, era: eraOf(releasedAt) }];
  });
  return sets.sort((a, b) => b.releasedAt.localeCompare(a.releasedAt));
}

export function listFrameSets(): Promise<FrameSet[]> {
  known ??= readFrameSets().catch((error) => {
    known = null;
    throw error;
  });
  return known;
}

/** Le cadre d'une carte du deck. `null` : Scryfall ne la connaît pas. */
export async function readCardFrame(
  card: Card,
  face: number,
  options: LookupOptions = {},
): Promise<CardFrame | null> {
  const { data } = await createClient(options)(`${API}/cards/collection`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifiers: [scryfallIdentifier(card, face)] }),
  });
  const parsed = v.safeParse(RawFrame, data[0]);
  if (!parsed.success) return null;
  const { frame, border_color, frame_effects, full_art } = parsed.output;
  return {
    era: frame,
    border: border_color,
    effects: frame_effects ?? [],
    isFullArt: full_art ?? false,
  };
}
