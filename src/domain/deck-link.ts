import { type DeckSection, parseDecklist } from "./decklist.ts";

export type DeckLink =
  | { site: "archidekt"; id: string }
  | { site: "moxfield"; id: string }
  | { site: "edhrec"; path: string };

export type ListedCard = {
  quantity: number;
  name: string;
  section: DeckSection;
  set?: string | undefined;
  number?: string | undefined;
};

/** Reconnaît un lien de deck seul dans le champ. Un lien au milieu d'une liste n'en est pas un. */
export function parseDeckLink(text: string): DeckLink | null {
  const link = text.trim();
  if (/\s/.test(link) || link.length > 300) return null;
  const match = /^(?:https?:\/\/)?(?:www\.)?([a-z]+\.com)(\/[^?#]*)/i.exec(link);
  const [, host = "", path = ""] = match ?? [];
  const site = host.toLowerCase();
  if (site === "archidekt.com") {
    const id = /^\/(?:api\/)?decks\/(\d{1,12})(?:\/|$)/.exec(path)?.[1];
    return id ? { site: "archidekt", id } : null;
  }
  if (site === "moxfield.com") {
    const id = /^\/decks\/([A-Za-z0-9_-]{6,40})(?:\/|$)/.exec(path)?.[1];
    return id ? { site: "moxfield", id } : null;
  }
  if (site === "edhrec.com") {
    // Un commandant, ou la liste de ses decks, mène à son deck moyen.
    const slug =
      /^\/(?:average-decks|commanders|decks)\/([a-z0-9-]+(?:\/[a-z0-9-]+){0,3})\/?$/.exec(
        path,
      )?.[1];
    return slug ? { site: "edhrec", path: slug } : null;
  }
  return null;
}

/** Un deck précis vu sur EDHREC : le site demande aux robots de ne pas lire ces pages. */
export const isDeckPreview = (text: string): boolean =>
  /^(?:https?:\/\/)?(?:www\.)?edhrec\.com\/deckpreview\//i.test(text.trim());

/** Le presse-papiers peut contenir n'importe quoi : une liste compte surtout des lignes « 1 Sol Ring ». */
export function looksLikeDeck(text: string): boolean {
  const lines = text.split("\n").filter((line) => line.trim() !== "");
  const cards = lines.filter((line) => /^\s*\d{1,3}x?\s+\S/i.test(line));
  return cards.length > 0 && cards.length >= lines.length * 0.6;
}

/** Les titres que `parseDecklist` sait lire, dans l'ordre de l'écran. */
export const DECK_TITLES: [DeckSection, string][] = [
  ["commander", "Commander"],
  ["main", "Deck"],
  ["companion", "Companion"],
  ["sideboard", "Sideboard"],
  ["maybeboard", "Maybeboard"],
  ["tokens", "Tokens"],
];

export function writeLine({ quantity, name, set, number }: ListedCard): string {
  const plain = `${quantity} ${name}`;
  if (!set) return plain;
  const full = `${plain} (${set.toUpperCase()})${number ? ` ${number}` : ""}`;
  // Une extension ou un numéro inhabituel se lirait comme une partie du nom : le nom seul suffit.
  return parseDecklist(full).entries[0]?.name === name ? full : plain;
}

/** Écrit une liste que `parseDecklist` relit sans perte. */
export function writeDecklist(cards: ListedCard[]): string {
  return DECK_TITLES.flatMap(([section, title]) => {
    const lines = cards.filter((card) => card.section === section && card.quantity > 0);
    return lines.length > 0 ? [[title, ...lines.map(writeLine)].join("\n")] : [];
  }).join("\n\n");
}
