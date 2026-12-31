import { fold, type Printing } from "./printing.ts";

/** Une extension qui a au moins un visuel de la carte. */
export type CardSet = {
  /** En majuscules, comme « LTR ». */
  code: string;
  name: string;
  /** Les numéros de la carte dans cette extension, sans doublon. */
  numbers: string[];
};

/** Les extensions d'une carte, toutes sources réunies, dans l'ordre alphabétique. */
export function listSets(printings: Printing[]): CardSet[] {
  const sets = new Map<string, CardSet>();
  for (const { card, setName } of printings) {
    const code = card.set.toUpperCase();
    if (!code) continue;
    const known = sets.get(code) ?? { code, name: "", numbers: [] };
    sets.set(code, {
      code,
      name: known.name || setName,
      numbers: known.numbers.includes(card.number)
        ? known.numbers
        : [...known.numbers, card.number],
    });
  }
  return [...sets.values()].sort((a, b) =>
    (a.name || a.code).localeCompare(b.name || b.code, "fr", { sensitivity: "base" }),
  );
}

/** Cherche par code, par nom ou par numéro de carte. Le code exact passe en premier. */
export function searchSets(sets: CardSet[], query: string): CardSet[] {
  const wanted = fold(query).replace(/^#/, "");
  if (wanted === "") return sets;
  const rank = ({ code, name, numbers }: CardSet) => {
    if (fold(code) === wanted) return 0;
    if (fold(code).startsWith(wanted)) return 1;
    if (fold(name).includes(wanted)) return 2;
    return numbers.some((number) => fold(number).startsWith(wanted)) ? 3 : 4;
  };
  return sets
    .map((set) => ({ set, order: rank(set) }))
    .filter(({ order }) => order < 4)
    .sort((a, b) => a.order - b.order)
    .map(({ set }) => set);
}
