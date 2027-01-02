import type { Card } from "./card.ts";
import type { CardSet } from "./card-set.ts";
import { type CopyChoices, cardOfCopy, resizeCopies } from "./copies.ts";
import type { Printing } from "./printing.ts";
import { withType } from "./project.ts";
import { drawRandom } from "./random.ts";

export type DeckSetEntry = CopyChoices & {
  line: { line: number; quantity: number; section: string; set?: string | undefined };
  fallback?: boolean;
};

export type DeckSetPlan = {
  /** Les lignes qui changent, avec leur nouveau visuel. */
  changes: { line: number; card: Card }[];
  /** Cartes qui gardent leur visuel. */
  unchanged: number;
  /** Visuels choisis à la main que cette extension peut remplacer. */
  chosen: number;
};

/** Une extension, et le nombre de cartes du deck qui y ont un visuel. */
export type DeckSetOption = CardSet & { count: number };

/** Les visuels d'une ligne avant le changement. */
export type SavedVisuals = Pick<
  DeckSetEntry,
  "card" | "alternates" | "copyChoices" | "fallback"
> & {
  line: number;
};

/** Les jetons et les cartes introuvables ne sont pas concernés. */
const isConcerned = ({ card, line }: DeckSetEntry) => card !== null && line.section !== "tokens";

/** Au moins un visuel, même pour une carte à 0 exemplaire. */
const shownCards = (entry: DeckSetEntry) =>
  Array.from({ length: Math.max(entry.line.quantity, 1) }, (_, copy) => cardOfCopy(entry, copy));

/**
 * Un deck importé d'un site écrit une édition pour chaque carte : ce n'est pas un choix.
 * Quelques éditions écrites dans une liste en sont un.
 */
const hasFewWrittenSets = (entries: DeckSetEntry[]) =>
  entries.filter(({ line }) => line.set !== undefined).length * 2 <= entries.length;

/** Choisi dans la galerie, écrit dans la liste, ou plusieurs visuels parmi les exemplaires. */
function isChosen(
  entry: DeckSetEntry,
  manualLines: ReadonlySet<number>,
  isWrittenChosen: boolean,
): boolean {
  return (
    manualLines.has(entry.line.line) ||
    (isWrittenChosen && entry.line.set !== undefined) ||
    new Set(shownCards(entry).map((card) => card?.id)).size > 1
  );
}

/** Le français, puis l'anglais. Ensuite : Scryfall net, Gatherer, Scryfall flou, Wizards. */
function rank({ card, source, highRes }: Printing): number {
  const language = card.lang === "fr" ? 0 : card.lang === "en" ? 1 : 2;
  const quality = { scryfall: highRes === false ? 2 : 0, gatherer: 1, wizards: 3 }[source];
  return language * 4 + quality;
}

/** Le plus petit numéro est la version ordinaire ; les variantes suivent. */
const numberOf = ({ card }: Printing) => Number.parseInt(card.number, 10) || Number.MAX_VALUE;

export function pickSetPrinting(printings: Printing[], set: string): Card | undefined {
  return printings
    .filter(({ card }) => card.set.toUpperCase() === set.toUpperCase())
    .sort((a, b) => rank(a) - rank(b) || numberOf(a) - numberOf(b))[0]?.card;
}

/** Ce qui changerait, sans rien changer. */
export function planDeckSet<E extends DeckSetEntry>(
  entries: E[],
  printingsOf: (entry: E) => Printing[],
  set: string,
  { keepChosen, manualLines }: { keepChosen: boolean; manualLines: ReadonlySet<number> },
): DeckSetPlan {
  const plan: DeckSetPlan = { changes: [], unchanged: 0, chosen: 0 };
  const concerned = entries.filter(isConcerned);
  const isWrittenChosen = hasFewWrittenSets(concerned);
  for (const entry of concerned) {
    const card = pickSetPrinting(printingsOf(entry), set);
    const isSame = !card || shownCards(entry).every((shown) => shown?.id === card.id);
    const chosen = !isSame && isChosen(entry, manualLines, isWrittenChosen);
    if (chosen) plan.chosen += 1;
    if (isSame || (chosen && keepChosen)) plan.unchanged += 1;
    else plan.changes.push({ line: entry.line.line, card });
  }
  return plan;
}

/**
 * Un visuel au hasard pour chaque exemplaire, différents tant qu'il en reste : en français quand il
 * existe, net quand il existe. `drawn` : les lignes déjà tirées au hasard, qui ne sont pas des choix.
 */
export function planRandom<E extends DeckSetEntry>(
  entries: E[],
  printingsOf: (entry: E) => Printing[],
  {
    keepChosen,
    manualLines,
    drawn = new Set(),
  }: { keepChosen: boolean; manualLines: ReadonlySet<number>; drawn?: ReadonlySet<number> },
  random?: () => number,
): { line: number; cards: Card[] }[] {
  const concerned = entries.filter(isConcerned);
  const isWrittenChosen = hasFewWrittenSets(concerned);
  return concerned.flatMap((entry) => {
    const { line, quantity } = entry.line;
    const isFree = drawn.has(line) && !manualLines.has(line);
    if (keepChosen && !isFree && isChosen(entry, manualLines, isWrittenChosen)) return [];
    const all = printingsOf(entry);
    const languages = ["fr", "en"].map((lang) => all.filter(({ card }) => card.lang === lang));
    const pool = languages.find((each) => each.length > 0) ?? all;
    const sharp = pool.filter(({ highRes }) => highRes !== false);
    const shown = new Set(shownCards(entry).map((card) => card?.id));
    const cards = drawRandom(sharp.length > 0 ? sharp : pool, Math.max(quantity, 1), {
      avoid: ({ card }) => shown.has(card.id),
      ...(random ? { random } : {}),
    }).map(({ card }) => card);
    return cards.some(({ id }) => !shown.has(id)) ? [{ line, cards }] : [];
  });
}

/** Les extensions où au moins une carte du deck existe, la plus fournie d'abord. */
export function availableSets<E extends DeckSetEntry>(
  entries: E[],
  printingsOf: (entry: E) => Printing[],
): DeckSetOption[] {
  const sets = new Map<string, DeckSetOption>();
  for (const entry of entries.filter(isConcerned)) {
    const seen = new Set<string>();
    for (const { card, setName } of printingsOf(entry)) {
      const code = card.set.toUpperCase();
      if (!code) continue;
      const known = sets.get(code) ?? { code, name: "", numbers: [], count: 0 };
      sets.set(code, {
        code,
        name: known.name || setName,
        numbers: known.numbers.includes(card.number)
          ? known.numbers
          : [...known.numbers, card.number],
        count: known.count + (seen.has(code) ? 0 : 1),
      });
      seen.add(code);
    }
  }
  return [...sets.values()].sort(
    (a, b) => b.count - a.count || (a.name || a.code).localeCompare(b.name || b.code, "fr"),
  );
}

export function saveVisuals(entries: DeckSetEntry[], lines: number[]): SavedVisuals[] {
  return entries
    .filter(({ line }) => lines.includes(line.line))
    .map(({ line, card, fallback, alternates, copyChoices }) => ({
      line: line.line,
      card,
      ...(fallback === undefined ? {} : { fallback }),
      ...(copyChoices ? { alternates, copyChoices } : {}),
    }));
}

/** Remet les visuels gardés. Les quantités et les faces à imprimer restent celles d'aujourd'hui. */
export function restoreVisuals<E extends DeckSetEntry>(entries: E[], saved: SavedVisuals[]): E[] {
  return entries.map((entry) => {
    const found = saved.find(({ line }) => line === entry.line.line);
    if (!found) return entry;
    const { line: _line, ...visuals } = found;
    const { alternates: _alternates, copyChoices: _copyChoices, ...rest } = entry;
    const card =
      visuals.card && withType(visuals.card, entry.card?.typeLine, entry.card?.printedNames);
    // Les deux champs retirés sont facultatifs : le reste est bien un `E`.
    return resizeCopies({ ...rest, ...visuals, card } as E, entry.line.quantity);
  });
}
