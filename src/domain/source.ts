import { CARD_IMAGE_ORIGIN, type Card, WIZARDS_IMAGE_ORIGIN } from "./card.ts";

export type ImageSource = "scryfall" | "gatherer" | "wizards";

/** Des noms propres : les mêmes dans toutes les langues. */
export const SOURCE_NAMES: Record<ImageSource, string> = {
  scryfall: "Scryfall",
  gatherer: "Gatherer",
  wizards: "Wizards",
};

/** L'adresse de l'image dit d'où elle vient. Seules les origines admises entrent dans un deck. */
export function imageSource(card: Card, face = 0): ImageSource {
  const url = card.faces[face]?.originalUrl ?? CARD_IMAGE_ORIGIN;
  if (url.startsWith(CARD_IMAGE_ORIGIN)) return "scryfall";
  return url.startsWith(WIZARDS_IMAGE_ORIGIN) ? "wizards" : "gatherer";
}
