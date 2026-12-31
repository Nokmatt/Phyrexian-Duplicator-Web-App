import type { Card } from "./card.ts";
import type { OnlyFace } from "./faces.ts";

export type CopyChoices = {
  card: Card | null;
  /** Autres visuels utilisés par cette ligne, chacun une seule fois. */
  alternates?: Card[] | undefined;
  /** Par exemplaire : 0 pour `card`, n pour `alternates[n - 1]`. Un exemplaire absent vaut 0. */
  copyChoices?: number[] | undefined;
  /** Seule face à imprimer d'une carte à double face, pour tous ses exemplaires. */
  onlyFace?: OnlyFace | undefined;
};

/** Le visuel d'un exemplaire. `copy` commence à 0. */
export function cardOfCopy(entry: CopyChoices, copy: number): Card | null {
  const choice = entry.copyChoices?.[copy] ?? 0;
  return (choice > 0 ? entry.alternates?.[choice - 1] : undefined) ?? entry.card;
}

/** Range les choix : chaque autre visuel une fois, les inutilisés retirés, aucun champ sans choix. */
function withCopies<E extends CopyChoices>(entry: E, cards: (Card | null)[]): E {
  const { alternates: _alternates, copyChoices: _copyChoices, ...rest } = entry;
  const alternates: Card[] = [];
  const copyChoices = cards.map((card) => {
    if (!card || card.id === entry.card?.id) return 0;
    const known = alternates.findIndex(({ id }) => id === card.id);
    return known >= 0 ? known + 1 : alternates.push(card);
  });
  while (copyChoices.at(-1) === 0) copyChoices.pop();
  // Les deux champs retirés sont facultatifs : le reste est bien un `E`.
  return (copyChoices.length > 0 ? { ...rest, alternates, copyChoices } : rest) as E;
}

const chosenCards = (entry: CopyChoices, count: number) =>
  Array.from({ length: count }, (_, copy) => cardOfCopy(entry, copy));

/** Un même visuel pour toute la ligne : les choix particuliers s'effacent. */
export function clearCopies<E extends CopyChoices>(entry: E): E {
  return entry.copyChoices ? withCopies(entry, []) : entry;
}

/** Change le visuel d'un seul exemplaire. Rend le même objet si rien ne change. */
export function chooseCopyCard<E extends CopyChoices>(entry: E, copy: number, card: Card): E {
  if (cardOfCopy(entry, copy)?.id === card.id) return entry;
  const cards = chosenCards(entry, Math.max(entry.copyChoices?.length ?? 0, copy + 1));
  cards[copy] = card;
  return withCopies(entry, cards);
}

/** Oublie les choix au-delà de `quantity`. Avec 0, garde tout : la carte peut être réintégrée. */
export function resizeCopies<E extends CopyChoices>(entry: E, quantity: number): E {
  if (quantity === 0 || (entry.copyChoices?.length ?? 0) <= quantity) return entry;
  return withCopies(entry, chosenCards(entry, quantity));
}

/** Exemplaires voisins de même visuel regroupés, pour le PDF. */
export function printRuns(
  entry: CopyChoices,
  quantity: number,
): { quantity: number; card: Card }[] {
  const runs: { quantity: number; card: Card }[] = [];
  for (const card of chosenCards(entry, quantity)) {
    if (!card) continue;
    const last = runs.at(-1);
    if (last?.card.id === card.id) last.quantity += 1;
    else runs.push({ quantity: 1, card });
  }
  return runs;
}
