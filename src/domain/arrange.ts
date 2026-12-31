import type { Card } from "./card.ts";
import { CARD_GROUPS, type CardGroup } from "./card-type.ts";

/** Ordres proposés pour les vignettes. « list » est l'ordre écrit par la personne. */
export const ORDERS = ["list", "name", "type", "mana"] as const;
export type Order = (typeof ORDERS)[number];

type Entry = { line: { name: string }; card: Card | null };

export const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .trim();

/** Cherche dans le nom anglais et dans le nom écrit, sans casse ni accents. */
export function matchesSearch({ line, card }: Entry, query: string): boolean {
  const wanted = plain(query);
  return [line.name, card?.name ?? ""].some((name) => plain(name).includes(wanted));
}

/** La valeur d'un symbole : « 3 » vaut 3, « X » 0, « 2/W » 2, tout autre symbole 1. */
function symbolValue(symbol: string): number {
  const amount = Number.parseInt(symbol, 10);
  if (!Number.isNaN(amount)) return amount;
  return /^[XYZ]$/.test(symbol) ? 0 : 1;
}

const costValue = (cost: string) =>
  [...cost.matchAll(/\{([^}]+)\}/g)].reduce((sum, [, symbol = ""]) => sum + symbolValue(symbol), 0);

/**
 * Valeur de mana dans le deck, ou `undefined` si le coût est inconnu.
 * Une carte scindée ou une salle additionne ses deux moitiés ; une aventure ne compte que la créature.
 */
export function manaValue({ faces, typeLine = "" }: Card): number | undefined {
  const parts = faces[0]?.parts ?? [];
  const counted = /Instant|Sorcery|Room/.test(typeLine) ? parts : parts.slice(0, 1);
  const costs = counted.flatMap(({ manaCost }) => (manaCost === undefined ? [] : [manaCost]));
  if (costs.length === 0) return undefined;
  return costs.reduce((sum, cost) => sum + costValue(cost), 0);
}

export type Block<E> = { group: CardGroup | null; entries: E[] };

/** Range des cartes. À égalité, l'ordre de la liste reste. Seul l'ordre par type fait des groupes. */
export function arrange<E extends Entry>(
  entries: E[],
  order: Order,
  groupOf: (entry: E) => CardGroup,
): Block<E>[] {
  if (order === "type")
    return CARD_GROUPS.map((group) => ({
      group,
      entries: entries.filter((entry) => groupOf(entry) === group),
    })).filter((block) => block.entries.length > 0);
  const byName = (a: E, b: E) =>
    (a.card?.name ?? a.line.name).localeCompare(b.card?.name ?? b.line.name, "en");
  // Un coût inconnu va à la fin.
  const mana = ({ card }: E) => (card && manaValue(card)) ?? Number.MAX_SAFE_INTEGER;
  const sorted =
    order === "name"
      ? entries.toSorted(byName)
      : order === "mana"
        ? entries.toSorted((a, b) => mana(a) - mana(b))
        : entries;
  return [{ group: null, entries: sorted }];
}
