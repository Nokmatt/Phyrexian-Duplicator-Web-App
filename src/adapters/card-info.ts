import type { Card } from "../domain/card.ts";
import { withType } from "../domain/project.ts";
import { imageSource } from "../domain/source.ts";
import { createClient, type LookupOptions, toCard } from "./scryfall.ts";

const COLLECTION = "https://api.scryfall.com/cards/collection";
/** Le plus grand groupe que Scryfall accepte. */
const BATCH_SIZE = 75;

/** Une image de Scryfall : elle seule a un identifiant connu de Scryfall et une netteté. */
const isScryfallImage = (card: Card) => card.faces.length > 0 && imageSource(card) === "scryfall";
const lacksPrintInfo = (card: Card) =>
  isScryfallImage(card) &&
  // Composée de deux tirages : ses informations étaient déjà connues.
  !card.back &&
  (card.lowRes === undefined || card.faces.some(({ parts }) => parts === undefined));

/** Il manque à cette carte une information ajoutée après l'enregistrement de son deck. */
export const lacksInfo = (card: Card) => card.typeLine === undefined || lacksPrintInfo(card);

/** Ce que Scryfall sait de l'image choisie. L'image, l'édition et la langue ne changent pas. */
function withPrintInfo(card: Card, found: Card | undefined): Card {
  if (!found || !lacksPrintInfo(card)) return card;
  return {
    ...card,
    ...(card.lowRes === undefined && found.lowRes !== undefined ? { lowRes: found.lowRes } : {}),
    faces: card.faces.map((face, index) => {
      const parts = face.parts ?? found.faces[index]?.parts;
      return parts ? { ...face, parts } : face;
    }),
  };
}

/**
 * Lit, par groupes, ce qui manque aux cartes d'un ancien deck : type, netteté, coûts.
 * Rend de quoi compléter une carte ; la même carte, le même objet, si rien ne lui manque.
 */
export async function findInfo(
  cards: Card[],
  options: LookupOptions & { onProgress?: (progress: number) => void } = {},
): Promise<(card: Card) => Card> {
  const request = createClient(options);
  const byId = new Map<string, Card>();
  const typeByOracle = new Map<string, string>();
  const typeByName = new Map<string, string>();
  const wanted = new Map<string, { id: string } | { oracle_id: string } | { name: string }>();
  for (const card of cards.filter(lacksInfo)) {
    const { id, oracleId, name } = card;
    if (lacksPrintInfo(card)) wanted.set(id, { id });
    else if (oracleId) wanted.set(oracleId, { oracle_id: oracleId });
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
      if (!found) continue;
      byId.set(found.card.id, found.card);
      const { typeLine } = found.card;
      if (!typeLine) continue;
      if (found.oracleId) typeByOracle.set(found.oracleId, typeLine);
      typeByName.set(found.card.name, typeLine);
    }
    options.onProgress?.(Math.min((start + BATCH_SIZE) / identifiers.length, 1));
  }
  return (card) => {
    const found = byId.get(card.id);
    const { oracleId, name } = card;
    const typeLine =
      found?.typeLine ?? (oracleId && typeByOracle.get(oracleId)) ?? typeByName.get(name);
    return withType(withPrintInfo(card, found), typeLine || undefined);
  };
}
