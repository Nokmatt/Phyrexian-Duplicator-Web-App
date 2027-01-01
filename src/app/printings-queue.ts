import type { GathererPage, SourceOutcome, SourceSearch } from "../adapters/all-printings.ts";
import type { Card } from "../domain/card.ts";
import { isCreation } from "../domain/creation.ts";
import { type Printing, sortPrintings } from "../domain/printing.ts";
import type { ImageSource } from "../domain/source.ts";

export type SourceState = {
  status: "pending" | "running" | "failed" | SourceOutcome;
  printings: Printing[];
  /** De 0 à 1. Absent : la source ne donne pas le total. */
  progress?: number | undefined;
  page?: GathererPage | undefined;
};

/** Ce qui est connu des éditions d'une carte. */
export type CardSearch = Record<ImageSource, SourceState> & {
  card: Card;
  /** Toutes les sources réunies : tout le français, puis tout l'anglais. */
  printings: Printing[];
  /** La source qui a répondu en dernier. */
  last: ImageSource;
};

export type PrintingsState = {
  cards: Record<string, CardSearch>;
  /** Les cartes du deck préparé, sans doublon. Vide quand aucune préparation n'est suivie. */
  deck: string[];
  /** La dernière carte qui a avancé. */
  last: string | null;
  /** Début de la lecture du deck, selon `performance.now()`. */
  since?: number | undefined;
};

export const NO_SEARCH: PrintingsState = { cards: {}, deck: [], last: null };

/** Lues sur le réseau, page par page : ce sont elles qui prennent du temps. */
const READ_SOURCES = ["scryfall", "gatherer"] as const;
const SOURCES = [...READ_SOURCES, "wizards"] as const;
const PENDING: SourceState = { status: "pending", printings: [] };

export const isSettled = ({ status }: SourceState) => status !== "pending" && status !== "running";
export const isRead = (search: CardSearch) => SOURCES.every((source) => isSettled(search[source]));

/** Une carte garde la même recherche, quelle que soit l'édition choisie. */
export function printingsKey(card: Card): string {
  if (isCreation(card)) return `creation:${card.id}`;
  return card.oracleId ? `oracle:${card.oracleId}` : `name:${card.name}`;
}

const merge = (search: CardSearch) =>
  sortPrintings(SOURCES.flatMap((source) => search[source].printings));

/** Une voie par source, une carte à la fois dans chaque voie. Les voies avancent ensemble. */
export function createPrintingsQueue({
  search,
  onChange,
}: {
  search: Record<ImageSource, SourceSearch>;
  onChange: (state: PrintingsState) => void;
}) {
  let state = NO_SEARCH;
  let onRead: ((search: CardSearch) => void) | undefined;
  const waiting: Record<ImageSource, string[]> = { scryfall: [], gatherer: [], wizards: [] };
  const running: Record<ImageSource, { key: string; controller: AbortController } | null> = {
    scryfall: null,
    gatherer: null,
    wizards: null,
  };

  const publish = (next: Partial<PrintingsState>) => {
    state = { ...state, ...next };
    onChange(state);
  };

  const update = (key: string, source: ImageSource, next: SourceState) => {
    const before = state.cards[key];
    if (!before) return;
    const card = { ...before, [source]: next, last: source };
    if (next.printings !== before[source].printings) card.printings = merge(card);
    publish({ cards: { ...state.cards, [key]: card }, last: key });
  };

  async function advance(source: ImageSource): Promise<void> {
    if (running[source]) return;
    const key = waiting[source].shift();
    const card = key === undefined ? undefined : state.cards[key]?.card;
    if (key === undefined || !card) return;
    const controller = new AbortController();
    const { signal } = controller;
    running[source] = { key, controller };
    // Ce qui était reçu avant une panne reste affiché jusqu'à la première page de la reprise.
    let printings = state.cards[key]?.[source].printings ?? [];
    update(key, source, { status: "running", printings, progress: 0 });
    let end: SourceState;
    try {
      const result = await search[source](card, {
        signal,
        onStep: (step) => {
          if (signal.aborted) return;
          printings = step.printings;
          update(key, source, { status: "running", ...step });
        },
      });
      end = { status: result.outcome, printings: result.printings };
    } catch {
      end = { status: "failed", printings };
    }
    // Après un arrêt, une autre recherche a pu prendre la voie : celle-ci ne touche plus à rien.
    if (signal.aborted) return;
    running[source] = null;
    update(key, source, end);
    const done = state.cards[key];
    if (done && isRead(done) && state.deck.includes(key)) onRead?.(done);
    void advance(source);
  }

  /** Ajoute les cartes inconnues. Rend l'état complété, sans le publier. */
  const withCards = (cards: Card[]) => {
    const known = { ...state.cards };
    for (const card of cards) {
      // Une carte de la personne n'existe sur aucun site : rien à lire.
      const initial: SourceState = isCreation(card) ? { status: "done", printings: [] } : PENDING;
      known[printingsKey(card)] ??= {
        card,
        scryfall: initial,
        gatherer: initial,
        wizards: initial,
        printings: [],
        last: "scryfall",
      };
    }
    return known;
  };

  const start = () => {
    for (const source of SOURCES) void advance(source);
  };

  const stop = () => {
    onRead = undefined;
    const cards = { ...state.cards };
    for (const source of SOURCES) {
      waiting[source] = [];
      const now = running[source];
      if (!now) continue;
      now.controller.abort();
      running[source] = null;
      const card = cards[now.key];
      if (!card) continue;
      const stopped = { ...card, [source]: PENDING };
      cards[now.key] = { ...stopped, printings: merge(stopped) };
    }
    publish({ cards, deck: [], last: null });
  };

  /** Remet en file ce qui a échoué. */
  const retry = (keys: string[]) => {
    const cards = { ...state.cards };
    for (const key of keys)
      for (const source of SOURCES) {
        const card = cards[key];
        if (card?.[source].status !== "failed") continue;
        cards[key] = { ...card, [source]: { ...card[source], status: "pending" } };
        waiting[source].push(key);
      }
    publish({ cards });
    start();
  };

  return {
    stop,
    /** Arrête tout et oublie les éditions déjà lues. */
    clear() {
      stop();
      publish(NO_SEARCH);
    },
    /** Lit toutes les cartes d'un deck. `whenRead` reçoit chaque carte dont toutes les sources ont répondu. */
    startDeck(all: Card[], whenRead?: (search: CardSearch) => void) {
      stop();
      const cards = all.filter((card) => !isCreation(card));
      onRead = whenRead;
      const deck = [...new Set(cards.map(printingsKey))];
      publish({ cards: withCards(cards), deck, since: performance.now() });
      // Les cartes sans image française passent d'abord : ce sont elles qui peuvent changer.
      const french = new Set(cards.filter(({ lang }) => lang === "fr").map(printingsKey));
      for (const key of [
        ...deck.filter((each) => !french.has(each)),
        ...deck.filter((each) => french.has(each)),
      ]) {
        const known = state.cards[key];
        if (!known) continue;
        if (isRead(known)) onRead?.(known);
        for (const source of SOURCES)
          if (known[source].status === "pending") waiting[source].push(key);
      }
      retry(deck);
    },
    /** Une carte ouverte dans la galerie passe devant toutes les autres. */
    request(card: Card) {
      const key = printingsKey(card);
      if (!state.cards[key]) publish({ cards: withCards([card]) });
      for (const source of SOURCES) {
        if (state.cards[key]?.[source].status !== "pending") continue;
        waiting[source] = [key, ...waiting[source].filter((each) => each !== key)];
      }
      start();
    },
    retryCard: (card: Card) => retry([printingsKey(card)]),
    retryDeck: () => retry(state.deck),
  };
}

export type DeckProgress = {
  total: number;
  done: number;
  /** De 0 à 1, sur toutes les pages des deux sources. */
  value: number;
  /** La carte qui a avancé en dernier. */
  current: CardSearch | undefined;
  failed: Record<(typeof READ_SOURCES)[number], number>;
  /** Vrai quand Gatherer n'a pas pu être lu, faute d'aide locale. */
  noAide: boolean;
};

export function deckProgress({ cards, deck, last }: PrintingsState): DeckProgress {
  const searches = deck.flatMap((key) => cards[key] ?? []);
  const halves = searches.flatMap((search) => READ_SOURCES.map((source) => search[source]));
  const read = halves.reduce(
    (sum, half) =>
      sum + (isSettled(half) ? 1 : half.status === "running" ? (half.progress ?? 0) : 0),
    0,
  );
  const latest = last === null ? undefined : cards[last];
  const failed = (source: ImageSource) =>
    searches.filter((search) => search[source].status === "failed").length;
  return {
    total: searches.length,
    done: searches.filter(isRead).length,
    value: halves.length > 0 ? read / halves.length : 1,
    current: latest && !isRead(latest) ? latest : searches.find((search) => !isRead(search)),
    failed: { scryfall: failed("scryfall"), gatherer: failed("gatherer") },
    noAide: searches.some(({ gatherer }) => gatherer.status === "no-aide"),
  };
}
