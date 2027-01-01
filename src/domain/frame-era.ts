import { fold } from "./printing.ts";

/** Les grandes époques du cadre des cartes, nommées comme chez Scryfall. */
export const ERAS = ["1993", "1997", "2003", "2015", "future"] as const;
export type Era = (typeof ERAS)[number];

/** Le premier jour de chaque cadre : Mirage, la huitième édition, puis Magic 2015. */
const STARTS: [string, Era][] = [
  ["2014-07-18", "2015"],
  ["2003-07-28", "2003"],
  ["1996-10-08", "1997"],
];

/** Le cadre habituel d'une extension sortie ce jour-là. « future » ne concerne que des cartes à part. */
export const eraOf = (releasedAt: string): Era =>
  STARTS.find(([start]) => releasedAt >= start)?.[1] ?? "1993";

/** Une extension, et le cadre de la plupart de ses cartes. */
export type FrameSet = { code: string; name: string; releasedAt: string; era: Era };

export const BORDERS = ["black", "white", "silver", "gold", "borderless", "yellow"] as const;

/** Le cadre d'une carte précise, qui peut différer de celui de son extension. */
export type CardFrame = {
  era: Era;
  border: (typeof BORDERS)[number];
  /** Comme chez Scryfall : « legendary », « showcase », « extendedart », « inverted »… */
  effects: string[];
  isFullArt: boolean;
};

/** Cherche par code ou par nom. Le code exact passe en premier. */
export function searchFrameSets(sets: readonly FrameSet[], query: string): FrameSet[] {
  const wanted = fold(query);
  const rank = ({ code, name }: FrameSet) =>
    fold(code) === wanted
      ? 0
      : fold(code).startsWith(wanted)
        ? 1
        : fold(name).includes(wanted)
          ? 2
          : 3;
  return sets
    .map((set) => ({ set, order: wanted ? rank(set) : 0 }))
    .filter(({ order }) => order < 3)
    .sort((a, b) => a.order - b.order)
    .map(({ set }) => set);
}
