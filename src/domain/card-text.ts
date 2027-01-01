/** Un morceau de texte insécable : un mot, ou un symbole entre accolades. */
export type TextPiece = {
  text: string;
  italic: boolean;
  symbol: boolean;
  /** Un coût de loyauté, dessiné dans un écusson : « +1 », « −2 », « −X ». */
  loyalty?: boolean;
};
/** Des pièces collées forment un bloc : « {T}: » ne se coupe pas. */
export type TextWord = TextPiece[];
export type PlacedPiece = TextPiece & { x: number };
export type TextLine = { pieces: PlacedPiece[]; y: number; width: number };
export type Measure = (piece: TextPiece, size: number) => number;

/** L'apostrophe du clavier est droite ; une carte porte la courbe. */
export const printedText = (text: string) =>
  text
    .replaceAll("'", "’")
    .replace(/(^|[\s([—])"/g, "$1“")
    .replaceAll('"', "”");

/** En français, guillemets et ponctuation double ne quittent jamais leur mot en fin de ligne. */
const glued = (text: string) => text.replace(/« +/g, "«\u00a0").replace(/ +(?=[»:;!?])/g, "\u00a0");

/** « +1 : », « −X: » ou « [0]: » au début d'une capacité de planeswalker. */
const LOYALTY = /^\[?([+\-−–]?(?:\d{1,2}|X))\]?\s*:\s*/;
export const hasLoyaltyCost = (text: string) =>
  text.split(/\r?\n/).some((line) => LOYALTY.test(line.trim()));

/** Interligne, et espace entre deux paragraphes, en proportion du corps. */
const LINE = 1.05;
const PARAGRAPH = 0.45;

/**
 * Découpe un texte de règles. Un retour à la ligne ouvre un paragraphe, `*…*` passe en italique,
 * et un rappel entre parenthèses l'est toujours, comme sur une carte. « * » suivi d'un espace
 * ouvre un choix, avec sa puce. Avec `loyalty`, « +1 : » en
 * début de paragraphe devient un écusson.
 */
export function readCardText(text: string, { italic = false, loyalty = false } = {}): TextWord[][] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((written) => {
      const words: TextWord[] = [];
      const [ability = "", cost = ""] = (loyalty && LOYALTY.exec(written)) || [];
      const line = glued(written.slice(ability.length).replace(/^\* +/, "• "));
      if (cost) {
        const shown = cost.replace(/[-–]/, "−");
        words.push([{ text: shown, italic: false, symbol: true, loyalty: true }]);
      }
      let word: TextWord = [];
      let isStarred = false;
      let depth = 0;
      const close = () => {
        if (word.length > 0) words.push(word);
        word = [];
      };
      for (const [token] of line.matchAll(
        /\{[^{}\s]{1,8}\}|[^\S\u00a0]+|[*()]|(?:[^\s*(){}]|\u00a0)+|[{}]/g,
      )) {
        if (/^[^\S\u00a0]/.test(token)) close();
        else if (token === "*") isStarred = !isStarred;
        else {
          if (token === "(") depth += 1;
          const isItalic = italic !== (isStarred || depth > 0);
          const symbol = /^\{.+\}$/.test(token);
          const last = word.at(-1);
          // Deux morceaux du même style se dessinent ensemble : les lettres gardent leur approche.
          if (last && !symbol && !last.symbol && last.italic === isItalic) last.text += token;
          else word.push({ text: token, italic: isItalic, symbol });
          if (token === ")") depth = Math.max(0, depth - 1);
        }
      }
      close();
      return words;
    });
}

/** Place les mots ligne par ligne, à un corps donné. */
export function layoutText(
  paragraphs: TextWord[][],
  size: number,
  /** La largeur, ou celle de la ligne à cette hauteur, pour contourner un élément. */
  width: number | ((y: number) => number),
  measure: Measure,
  paragraphGap = PARAGRAPH,
): { lines: TextLine[]; height: number; overflows: boolean } {
  const widthAt = (y: number) => (typeof width === "number" ? width : width(y));
  const space = measure({ text: " ", italic: false, symbol: false }, size);
  const lines: TextLine[] = [];
  let y = 0;
  let overflows = false;
  for (const [index, words] of paragraphs.entries()) {
    if (index > 0) y += size * paragraphGap;
    let line: TextLine = { pieces: [], y, width: 0 };
    for (const word of words) {
      const widths = word.map((piece) => measure(piece, size));
      const total = widths.reduce((sum, each) => sum + each, 0);
      if (total > widthAt(y)) overflows = true;
      let x = line.pieces.length === 0 ? 0 : line.width + space;
      if (line.pieces.length > 0 && x + total > widthAt(y)) {
        lines.push(line);
        y += size * LINE;
        line = { pieces: [], y, width: 0 };
        x = 0;
      }
      for (const [position, piece] of word.entries()) {
        line.pieces.push({ ...piece, x });
        x += widths[position] ?? 0;
      }
      line.width = x;
    }
    lines.push(line);
    y += size * LINE;
  }
  return { lines, height: y, overflows };
}

/**
 * Le plus grand corps qui tient. Au plus petit corps lisible, un texte trop long garde `fits` à faux :
 * l'écran le dit, et rien n'est coupé en silence.
 */
export function fitText<T extends { height: number; overflows: boolean }>(
  layout: (size: number) => T,
  height: number,
  { max, min, step }: { max: number; min: number; step: number },
): T & { size: number; fits: boolean } {
  for (let size = max; ; size -= step) {
    const result = layout(size);
    const fits = result.height <= height && !result.overflows;
    if (fits || size - step < min) return { ...result, size, fits };
  }
}
