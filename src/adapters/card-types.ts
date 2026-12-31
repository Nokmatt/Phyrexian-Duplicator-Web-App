import type { Card } from "../domain/card.ts";
import { createClient, type LookupOptions, toCard } from "./scryfall.ts";

const COLLECTION = "https://api.scryfall.com/cards/collection";
/** Le plus grand groupe que Scryfall accepte. */
const BATCH_SIZE = 75;

export type CardTypes = (card: Card) => string | undefined;

/** Le type de chaque carte, par groupes, sans chercher d'édition ni d'image. */
export async function findTypes(
  cards: Card[],
  options: LookupOptions & { onProgress?: (progress: number) => void } = {},
): Promise<CardTypes> {
  const request = createClient(options);
  const byOracle = new Map<string, string>();
  const byName = new Map<string, string>();
  const wanted = new Map<string, { oracle_id: string } | { name: string }>();
  for (const { oracleId, name } of cards) {
    if (oracleId) wanted.set(oracleId, { oracle_id: oracleId });
    else wanted.set(name, { name: name.split(" // ")[0] ?? name });
  }
  const identifiers = [...wanted.values()];
  for (let start = 0; start < identifiers.length; start += BATCH_SIZE) {
    const { data } = await request(COLLECTION, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifiers: identifiers.slice(start, start + BATCH_SIZE) }),
    });
    for (const raw of data) {
      const found = toCard(raw);
      const typeLine = found?.card.typeLine;
      if (!found || !typeLine) continue;
      if (found.oracleId) byOracle.set(found.oracleId, typeLine);
      byName.set(found.card.name, typeLine);
    }
    options.onProgress?.(Math.min((start + BATCH_SIZE) / identifiers.length, 1));
  }
  return ({ oracleId, name }) => (oracleId && byOracle.get(oracleId)) ?? byName.get(name);
}
