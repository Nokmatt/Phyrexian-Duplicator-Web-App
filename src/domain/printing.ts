import type { Card } from "./card.ts";
import type { ImageSource } from "./source.ts";
/** Un tirage imprimé d'une carte, avec ce qui aide à le choisir. */
export type Printing = {
  card: Card;
  source: ImageSource;
  setName: string;
  /** Date de sortie, comme « 2023-08-04 ». Vide si inconnue. */
  releasedAt: string;
  fullArt: boolean;
  foil: boolean;
  /** Faux : image de basse définition. Absent : inconnu (Gatherer). */
  highRes: boolean | undefined;
};
/** Français d'abord, puis le plus récent. Rend une nouvelle liste. */
export function sortPrintings(printings: Printing[]): Printing[] {
  return printings
    .map((printing, index) => ({ printing, index }))
    .sort((a, b) => {
      const aFrench = a.printing.card.lang === "fr";
      const bFrench = b.printing.card.lang === "fr";
      if (aFrench !== bFrench) return aFrench ? -1 : 1;
      if (a.printing.releasedAt !== b.printing.releasedAt)
        return a.printing.releasedAt > b.printing.releasedAt ? -1 : 1;
      return a.index - b.index;
    })
    .map(({ printing }) => printing);
}
