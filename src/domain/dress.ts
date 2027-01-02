import type { FrameSet } from "./frame-era.ts";
import { changePart, isCopy, type PartId } from "./parts.ts";
import type { Scene } from "./scene.ts";
import { hasMark } from "./set-mark.ts";

/** Les éditions imprimées avec un bord blanc. */
const WHITE = new Set(
  "2ED 3ED 4ED 5ED 6ED 7ED 8ED 9ED CHR ATH BRB BTD DKM S99 S00 PTK SUM ITP RQS".split(" "),
);
export const WHITE_BORDER = "#f1f0ee";
export const borderOf = (code: string): string | null =>
  WHITE.has(code.toUpperCase()) ? WHITE_BORDER : null;

/** Toute la carte prend le dessin de cette édition. `null` : le cadre d'aujourd'hui. */
export function dressScene(scene: Scene, edition: FrameSet | null): Scene {
  const parts: Scene["parts"] = {};
  // Une partie réglée à part suit de nouveau la carte ; sa place et sa couleur restent.
  for (const [part, style] of Object.entries(scene.parts)) {
    const { era: _era, set: _set, ...rest } = style ?? {};
    if (Object.keys(rest).length > 0 || isCopy(part)) parts[part as PartId] = rest;
  }
  const { border } = parts;
  // Un bord que la personne a colorié reste le sien.
  const isOwn = border?.color && border.color !== WHITE_BORDER;
  const next = {
    ...scene,
    parts,
    era: edition?.era ?? "2015",
    set: edition?.code.toLowerCase() ?? null,
  };
  // Les premières éditions de base n'ont pas de symbole : il s'efface, et revient avec une autre.
  const isMarked = hasMark(next.set);
  const marked =
    isMarked === hasMark(scene.set) ? next : changePart(next, "symbol", { isRemoved: !isMarked });
  return isOwn
    ? marked
    : changePart(marked, "border", { color: edition ? borderOf(edition.code) : null });
}

/** Une seule partie prend le dessin de cette édition. `null` : elle suit la carte. */
export const dressPart = (scene: Scene, part: PartId, edition: FrameSet | null): Scene =>
  changePart(scene, part, {
    // Un symbole se dessine pareil à toute époque.
    era: part.startsWith("symbol") ? null : (edition?.era ?? null),
    set: edition?.code.toLowerCase() ?? null,
    ...(part.startsWith("border")
      ? { color: edition ? (borderOf(edition.code) ?? "#16120f") : null }
      : {}),
  });
