import * as v from "valibot";
import type { Card } from "../domain/card.ts";
import type { DeckToken } from "../domain/deck-tokens.ts";
import { createClient, type LookupOptions, toCard } from "./scryfall.ts";

const COLLECTION = "https://api.scryfall.com/cards/collection";
/** Le plus grand groupe que Scryfall accepte. */
const BATCH_SIZE = 75;

const Parts = v.object({
  all_parts: v.array(
    v.object({
      id: v.string(),
      component: v.string(),
      name: v.string(),
      type_line: v.optional(v.string()),
    }),
  ),
});
type Part = v.InferOutput<typeof Parts>["all_parts"][number];

/** Un jeton, ou une carte d'aide : emblème, donjon, « The Monarch ». Une carte du jeu, non. */
const isTokenPart = ({ component, name, type_line = "" }: Part) =>
  !name.endsWith("Checklist") &&
  (component === "token" ||
    (component === "combo_piece" && /^(Token|Emblem|Dungeon|Card)\b/.test(type_line)));

/** Les jetons que créent ces cartes, chacun une fois, dans l'ordre du deck. */
export async function findDeckTokens(
  cards: Card[],
  options: LookupOptions & { onProgress?: (progress: number) => void } = {},
): Promise<DeckToken[]> {
  const request = createClient(options);
  /** Lit les cartes demandées, par groupes, en avançant la barre de `from` à `to`. */
  const read = async (identifiers: object[], from: number, to: number) => {
    const found: unknown[] = [];
    for (let start = 0; start < identifiers.length; start += BATCH_SIZE) {
      const { data } = await request(COLLECTION, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers: identifiers.slice(start, start + BATCH_SIZE) }),
      });
      found.push(...data);
      const done = Math.min((start + BATCH_SIZE) / identifiers.length, 1);
      options.onProgress?.(from + (to - from) * done);
    }
    return found;
  };

  const wanted = new Map(
    cards.map(({ oracleId, name }) => [
      oracleId ?? name,
      oracleId ? { oracle_id: oracleId } : { name: name.split(" // ")[0] ?? name },
    ]),
  );
  const sources = await read([...wanted.values()], 0, 0.7);
  const ids = new Set(
    sources.flatMap((raw) => {
      const parsed = v.safeParse(Parts, raw);
      return parsed.success ? parsed.output.all_parts.filter(isTokenPart).map(({ id }) => id) : [];
    }),
  );
  const tokens = new Map<string, DeckToken>();
  for (const raw of await read(
    [...ids].map((id) => ({ id })),
    0.7,
    1,
  )) {
    const found = toCard(raw);
    if (!found) continue;
    const { name, set, number } = found.card;
    const oracleId = found.oracleId ?? found.card.id;
    // Un même jeton a souvent plusieurs tirages : le premier trouvé suffit.
    if (!tokens.has(oracleId)) tokens.set(oracleId, { name, set, number, oracleId });
  }
  return [...tokens.values()];
}
