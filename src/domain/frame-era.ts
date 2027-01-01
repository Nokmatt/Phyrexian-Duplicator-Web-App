import type { Era } from "./scene.ts";

/** Le premier jour de chaque cadre : Mirage, la huitième édition, puis Magic 2015. */
const STARTS: [string, Era][] = [
  ["2014-07-18", "2015"],
  ["2003-07-28", "2003"],
  ["1996-10-08", "1997"],
];

/** Ces deux extensions sont sorties avec un cadre d'une autre époque. */
const OTHERS: Record<string, Era> = { TSB: "1997", FUT: "future" };
/** Le cadre habituel d'une extension sortie ce jour-là. */
export const eraOf = (releasedAt: string, code = ""): Era =>
  OTHERS[code.toUpperCase()] ?? STARTS.find(([start]) => releasedAt >= start)?.[1] ?? "1993";

/** Une extension, et le cadre de la plupart de ses cartes. */
export type FrameSet = { code: string; name: string; releasedAt: string; era: Era };
