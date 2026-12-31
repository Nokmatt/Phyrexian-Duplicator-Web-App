import type { Card, CardFace } from "./card.ts";

/** Seule face à imprimer. Absent : toutes. */
export type OnlyFace = 0 | 1;

/** Le tirage d'où vient une face. */
export type FaceOrigin = Pick<Card, "id" | "set" | "number" | "lang" | "lowRes">;

const SEPARATOR = " + ";

export const isDoubleFaced = ({ faces }: Card) => faces.length === 2;

export function faceOrigin(card: Card, face: number): FaceOrigin {
  const { back } = card;
  if (!back) return card;
  if (face === 1) return back;
  return { ...card, id: card.id.slice(0, -(SEPARATOR.length + back.id.length)) };
}

/**
 * Le recto d'un tirage et le verso d'un autre, sans changer aucune image.
 * Des deux côtés du même tirage, rend ce tirage tel qu'il était.
 */
export function mixFaces(front: Card, back: Card): Card {
  const [recto] = front.faces;
  const verso = back.faces[1];
  if (!recto || !verso) return front;
  const { id, lowRes } = faceOrigin(front, 0);
  const origin = faceOrigin(back, 1);
  const { back: _back, ...rest } = front;
  const card: Card = { ...rest, id, lowRes, faces: [recto, verso] };
  if (origin.id === id) return card;
  return {
    ...card,
    id: `${id}${SEPARATOR}${origin.id}`,
    back: {
      id: origin.id,
      set: origin.set,
      number: origin.number,
      lang: origin.lang,
      lowRes: origin.lowRes,
    },
  };
}

/** Les faces à imprimer, avec leur position. Une carte à une seule face s'imprime toujours. */
export function printedFaces(
  card: Card,
  only: OnlyFace | undefined,
): { face: CardFace; index: number }[] {
  const faces = card.faces.map((face, index) => ({ face, index }));
  return only === undefined || !isDoubleFaced(card)
    ? faces
    : faces.filter(({ index }) => index === only);
}

/** Une des faces imprimées vient d'un scan peu net. */
export const hasBlurryFace = (card: Card, only: OnlyFace | undefined): boolean =>
  printedFaces(card, only).some(({ index }) => faceOrigin(card, index).lowRes === true);
