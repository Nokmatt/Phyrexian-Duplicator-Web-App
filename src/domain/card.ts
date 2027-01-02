/** Seule origine admise pour une image, qu'elle vienne du réseau, du stockage ou d'un fichier. */
export const CARD_IMAGE_ORIGIN = "https://cards.scryfall.io/";
export const GATHERER_IMAGE_ORIGIN = "https://gatherer-static.wizards.com/Cards/";
/** Marqueur transmis à l'écran : sans l'aide, une image de Gatherer ou de Wizards ne se télécharge pas. */
export const HELPER_MISSING = "helper-missing";
const GATHERER_IMAGE_PATTERN =
  /^https:\/\/gatherer-static\.wizards\.com\/Cards\/medium\/[0-9a-fA-F]{64}\.png$/;
/** Les jetons français que Wizards publie avec ses articles. */
export const WIZARDS_IMAGE_ORIGIN = "https://media.wizards.com/";
export const WIZARDS_PATH_PATTERN =
  /^\d{4}\/[a-z0-9]+\/([A-Za-z0-9]{8,24}\/)?(fr|en)_[0-9a-f]{10}\.png$/;
/** Une image de la personne, gardée par ce navigateur : `perso:<création>/<face>`. */
const CREATION_URL = /^perso:[0-9a-f]{8}(?:[0-9a-f]{8})?\/[01]$/;
export const isCreationUrl = (url: string) => CREATION_URL.test(url);
/** Seule liste d'origines admises. Hors de Scryfall, la forme exacte de l'adresse est exigée. */
export function isCardImage(url: string): boolean {
  return (
    url.startsWith(CARD_IMAGE_ORIGIN) ||
    CREATION_URL.test(url) ||
    GATHERER_IMAGE_PATTERN.test(url) ||
    (url.startsWith(WIZARDS_IMAGE_ORIGIN) &&
      WIZARDS_PATH_PATTERN.test(url.slice(WIZARDS_IMAGE_ORIGIN.length)))
  );
}
/**
 * Un nom imprimé et son coût, comme « {3}{B}{B} ». Coût vide : la carte n'en a pas.
 * Coût absent : inconnu, sur un deck enregistré avant l'affichage des coûts.
 */
export type CardPart = { name: string; manaCost?: string | undefined };
/** `parts` : une partie par face, deux pour une carte scindée ou une aventure. */
export type CardFace = {
  name: string;
  previewUrl: string;
  originalUrl: string;
  parts?: CardPart[] | undefined;
};
export type Card = {
  id: string;
  oracleId?: string | undefined;
  name: string;
  set: string;
  number: string;
  lang: string;
  /** Type imprimé, en anglais ; absent des decks enregistrés avant ce champ. */
  typeLine?: string | undefined;
  /** Ses noms imprimés, quand ils diffèrent de l'anglais : « Lance-rage » pour « Rage Thrower ». */
  printedNames?: string[] | undefined;
  /** Scan peu net selon Scryfall. Absent : autre source, ou deck enregistré avant ce champ. */
  lowRes?: boolean | undefined;
  faces: CardFace[];
  /** Le tirage du verso, quand il diffère de celui du recto. */
  back?: Pick<Card, "id" | "set" | "number" | "lang" | "lowRes"> | undefined;
};
