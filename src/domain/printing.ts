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

export type PrintingFilters = {
  source: "all" | ImageSource;
  lang: "all" | "fr" | "en";
  fullArt: boolean;
  foil: boolean;
  highRes: boolean;
  /** Nom ou code d'extension, sans tenir compte de la casse ni des accents. */
  set: string;
};

export const NO_FILTERS: PrintingFilters = {
  source: "all",
  lang: "all",
  fullArt: false,
  foil: false,
  highRes: false,
  set: "",
};

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** Le même tirage dans les deux sources : même extension et même numéro. */
const printKey = ({ card }: Printing) => `${card.set}/${card.number}`.toLowerCase();

/** Combien de filtres sont en place. */
export function countFilters(filters: PrintingFilters): number {
  return [
    filters.source !== "all",
    filters.lang !== "all",
    filters.fullArt,
    filters.foil,
    filters.highRes,
    fold(filters.set) !== "",
  ].filter(Boolean).length;
}

/** Garde l'ordre reçu. */
export function filterPrintings(printings: Printing[], filters: PrintingFilters): Printing[] {
  const set = fold(filters.set);
  // Gatherer ne dit rien de la pleine illustration ni du foil : le tirage de Scryfall répond pour lui.
  const having = (trait: "fullArt" | "foil") =>
    new Set(printings.filter((printing) => printing[trait]).map(printKey));
  const fullArt = filters.fullArt && having("fullArt");
  const foil = filters.foil && having("foil");
  return printings.filter(
    (printing) =>
      (filters.source === "all" || printing.source === filters.source) &&
      (filters.lang === "all" || printing.card.lang === filters.lang) &&
      (!fullArt || fullArt.has(printKey(printing))) &&
      (!foil || foil.has(printKey(printing))) &&
      (!filters.highRes || printing.highRes !== false) &&
      (set === "" ||
        fold(printing.card.set).startsWith(set) ||
        fold(printing.setName).includes(set)),
  );
}
