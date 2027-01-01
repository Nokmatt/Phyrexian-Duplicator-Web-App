import * as v from "valibot";
import { eraOf, type FrameSet } from "../domain/frame-era.ts";
import { createClient, type LookupOptions } from "./scryfall.ts";

const API = "https://api.scryfall.com";
/** Jetons, objets de collection et jeux à part : leurs cadres ne servent pas de modèle. */
const LEFT_OUT = new Set(["token", "memorabilia", "minigame", "vanguard", "treasure_chest"]);

const RawSet = v.object({
  code: v.pipe(v.string(), v.minLength(1)),
  name: v.string(),
  released_at: v.pipe(v.string(), v.isoDate()),
  set_type: v.string(),
  digital: v.boolean(),
  card_count: v.number(),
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
    return [{ code: code.toUpperCase(), name, releasedAt, era: eraOf(releasedAt, code) }];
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
