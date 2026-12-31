import { CARD_IMAGE_ORIGIN, type Card } from "./card.ts";

export type ImageSource = "scryfall" | "gatherer";

/** Des noms propres : les mêmes dans toutes les langues. */
export const SOURCE_NAMES: Record<ImageSource, string> = {
  scryfall: "Scryfall",
  gatherer: "Gatherer",
};

/** L'adresse de l'image dit d'où elle vient. Seules les origines admises entrent dans un deck. */
export function imageSource(card: Card): ImageSource {
  const url = card.faces[0]?.originalUrl ?? CARD_IMAGE_ORIGIN;
  return url.startsWith(CARD_IMAGE_ORIGIN) ? "scryfall" : "gatherer";
}
