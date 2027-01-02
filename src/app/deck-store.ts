import { create } from "zustand";
import { findInfo, lacksInfo } from "../adapters/card-info.ts";
import { DeckLinkError, type DeckLinkReason, readDeckLink } from "../adapters/deck-links.ts";

import { forgetImageSizes } from "../adapters/image-size.ts";
import { projectStore } from "../adapters/project-store.ts";
import { type CardRequest, findCards, type SearchStep } from "../adapters/scryfall.ts";
import { findFrenchToken } from "../adapters/wizards-tokens.ts";
import type { Card } from "../domain/card.ts";
import { markCommanders, withCommanders } from "../domain/commander.ts";
import { type CopyChoices, chooseCopyCard, resizeCopies } from "../domain/copies.ts";
import {
  appendCreation,
  type Creation,
  creationCard,
  isCreation,
  isInvented,
  replaceWithCreation,
} from "../domain/creation.ts";
import { type DeckLink, parseDeckLink } from "../domain/deck-link.ts";
import {
  planDeckSet,
  planRandom,
  restoreVisuals,
  type SavedVisuals,
  saveVisuals,
} from "../domain/deck-set.ts";
import { appendTokens, missingTokens, withMakers } from "../domain/deck-tokens.ts";
import { type DeckLine, type DeckProblem, parseDecklist } from "../domain/decklist.ts";
import type { OnlyFace } from "../domain/faces.ts";
import {
  chooseCard,
  defaultPrintChoices,
  matchesList,
  PROJECT_VERSION,
  type PrintChoices,
  type PrintGroup,
  type ProjectSnapshot,
  reuseCards,
  type StoredDeckSnapshot,
  withType,
} from "../domain/project.ts";
import { findLine, removeLine } from "../domain/remove-line.ts";
import { imageSource } from "../domain/source.ts";
import { useBackStore } from "./back-store.ts";
import { usePrintStore } from "./print-store.ts";
import { type CardSearch, printingsKey } from "./printings-queue.ts";
import { printingsQueue, usePrintingsStore } from "./printings-store.ts";

export type DeckEntry = CopyChoices & {
  line: DeckLine;
  fallback: boolean;
  /** Dernière quantité non nulle, pour réintégrer une carte à 0. */
  lastNonZero?: number;
  makers?: string[];
};
export type DeckStatus = "idle" | "loading" | "ready" | "error";
export type SaveState = "saved" | "unsaved" | "blocked" | "unavailable";
type DeckState = {
  /** Texte du champ, gardé quand on change de page. */
  text: string;
  status: DeckStatus;
  /** Avancement de la recherche des cartes, de 0 à 1. */
  searchProgress: number;
  /** Étape en cours de cette recherche. */
  searchStep: SearchStep | null;
  /** Lecture de ce qui manque à un ancien deck, de 0 à 1 ; `null` quand il n'y en a pas. */
  infoProgress: number | null;
  /** Le champ du lien, gardé quand on change de page. */
  link: string;
  /** Site du deck en cours de lecture. */
  linkSite: DeckLink["site"] | null;
  linkError: { site: DeckLink["site"]; reason: DeckLinkReason } | null;
  /** Recherche des jetons du deck, puis le nombre de jetons ajoutés. */
  tokenSearch: { value: number } | { added: number } | "failed" | null;
  /** Texte des cartes à l'écran ; `null` s'il n'est pas connu. */
  preparedText: string | null;
  /** Début de la recherche, selon `performance.now()`. */
  searchSince: number;
  /** Liste dépliée à côté des cartes. */
  listOpen: boolean;
  entries: DeckEntry[];
  problems: DeckProblem[];
  printChoices: PrintChoices;
  /** Ligne dont le bouton doit recevoir le focus après un passage à 0 ou une réintégration. */
  pendingFocusLine: number | null;
  saveState: SaveState;
  saveCorrupt: boolean;
  externalChange: boolean;
  /** Change à chaque remise à zéro : l'écran repart de son état de départ. */
  resets: number;
  /** Lignes dont la personne a choisi le visuel dans la galerie. Un deck rouvert n'en a pas. */
  manualLines: number[];
  /** Monte à chaque visuel changé par la lecture des éditions, donc sans geste de la personne. */
  betterCount: number;
  /** Les visuels d'avant « Visuels de tout le deck ». */
  deckSetUndo: SavedVisuals[] | null;
  toggleList: () => void;
  setText: (text: string) => void;
  setLink: (link: string) => void;
  /** Lit le deck de ce lien, l'écrit dans la liste et la prépare. Faux : la liste n'a pas changé. */
  readLink: (link: DeckLink) => Promise<boolean>;
  prepare: (text: string, discover?: boolean) => Promise<void>;
  /** Ajoute à la liste les jetons que créent les cartes du deck, puis la prépare. */
  addTokens: (automatic?: boolean) => Promise<void>;
  setPrintChoice: (group: PrintGroup, print: boolean) => void;
  setQuantity: (line: number, quantity: number) => void;
  /** Pour tous les exemplaires de la ligne. */
  chooseCard: (line: number, card: Card) => void;
  /** Pour un seul exemplaire ; `copy` commence à 0. */
  chooseCopyCard: (line: number, copy: number, card: Card) => void;
  /** Seule face à imprimer, ou les deux. */
  setOnlyFace: (line: number, onlyFace: OnlyFace | undefined) => void;
  /** Retire la carte entière, et sa ligne de la liste. Le focus ira à la carte voisine, ou au champ (0). */
  /** Désigne les commandants, dans la liste comme parmi les cartes. */
  setCommanders: (lines: number[]) => void;
  removeCard: (line: number) => void;
  clearPendingFocus: () => void;
  loadProject: () => Promise<void>;
  reloadExternal: () => Promise<void>;
  /** Fait d'un deck de la bibliothèque le deck en cours, enregistré comme tel. */
  openDeck: (snapshot: StoredDeckSnapshot) => void;
  /** Ajoute une carte de la personne à la liste, puis la prépare. */
  addCreation: (creation: Creation, quantity: number) => Promise<void>;
  /** Met la création à la place d'une carte introuvable. Faux : cette ligne a changé. */
  replaceMissing: (line: number, name: string, creation: Creation) => boolean;
  /** Vide le Duplicator et ce que le navigateur en garde. « Vault » reste intact. */
  reset: () => void;
  /** Lit les éditions d'un deck rouvert : sa préparation ne l'a pas fait pendant cette visite. */
  readEditions: () => void;
  /** Donne à toutes les cartes leur visuel de cette extension. */
  applyDeckSet: (set: string, keepChosen: boolean) => void;
  /** Un visuel au hasard pour chaque exemplaire de chaque carte. */
  randomDeck: (keepChosen: boolean) => void;
  undoDeckSet: () => void;
};

/** Préparation en cours. Une nouvelle préparation annule la précédente. */
let current: AbortController | null = null;
/** Lecture d'un lien en cours. À part : un lien refusé n'arrête pas les cartes qui se préparent. */
let linkReading: AbortController | null = null;

/** Lignes dont l'édition a été choisie, par la personne ou par sa liste : elles ne changent plus. */
const settledLines = new Set<number>();

/** Jetons ajoutés par l'application : leur édition est écrite, mais personne ne l'a choisie. */
const unchosenTokens = new Set<string>();
const editionKey = ({ name, set, number }: Pick<DeckLine, "name" | "set" | "number">) =>
  [name, set, number].join("|").toLowerCase();

/** Un deck rouvert ne dit plus d'où vient chaque visuel : tous valent un choix de la personne. */
function settleAll(entries: DeckEntry[]) {
  settledLines.clear();
  for (const { line, card } of entries) if (card) settledLines.add(line.line);
}

/** Une carte absente de Scryfall se cherche encore, par son nom. */
const cardToSearch = ({ line, card }: DeckEntry): Card =>
  card ?? { id: "", name: line.name, set: "", number: "", lang: "", faces: [] };

/** Les éditions déjà lues d'une carte du deck. */
export const knownPrintings = (entry: DeckEntry) =>
  usePrintingsStore.getState().cards[printingsKey(cardToSearch(entry))]?.printings ?? [];

async function toRequest({ name, set, number, section }: DeckLine): Promise<CardRequest> {
  if (section !== "tokens") return { name, set, number };
  // « Trésor » se cherche sous son nom anglais. Une extension écrite désigne déjà le jeton.
  return { name, set, number, isToken: true, ...(set ? {} : await findFrenchToken(name)) };
}

/**
 * Une fois les sources lues : le français le plus récent, ou l'anglais si la carte manquait.
 * Un deck enregistré avant les filtres reçoit aussi le type de ses cartes.
 */
function takeBetterPrinting({ card: searched, printings }: CardSearch) {
  // Une carte absente ne prend que Gatherer : par son nom seul, Scryfall rendrait aussi un jeton.
  const isMissing = searched.faces.length === 0;
  const best = isMissing ? printings.find(({ source }) => source === "gatherer") : printings[0];
  if (!best) return;
  const typeLine = printings.find(({ card }) => card.typeLine !== undefined)?.card.typeLine;
  // Le nom français reste celui de la carte, même devant un visuel anglais.
  const printedNames = printings.find(({ card }) => card.printedNames)?.card.printedNames;
  const isSearched = (entry: DeckEntry) =>
    printingsKey(cardToSearch(entry)) === printingsKey(searched);
  const isBetter = (entry: DeckEntry) =>
    !settledLines.has(entry.line.line) &&
    isSearched(entry) &&
    (isMissing ? entry.card === null : entry.card?.lang !== "fr" && best.card.lang === "fr");
  const { entries } = useDeckStore.getState();
  let changed = false;
  const updated = entries.map((entry) => {
    const card = isBetter(entry) ? best.card : isSearched(entry) ? entry.card : null;
    const typed =
      card &&
      withType(
        card,
        entry.card?.typeLine ?? (isMissing ? undefined : typeLine),
        entry.card?.printedNames ?? printedNames,
      );
    if (!typed || typed === entry.card) return entry;
    changed = true;
    return { ...entry, card: typed };
  });
  if (!changed) return;
  useDeckStore.setState((state) => ({ entries: updated, betterCount: state.betterCount + 1 }));
  scheduleSave();
}

/** Arrête la préparation ou la lecture en cours. */
function stopReading() {
  current?.abort();
  linkReading?.abort();
  useDeckStore.setState({ infoProgress: null, linkSite: null, linkError: null, tokenSearch: null });
}

/** Un jeton d'un ancien deck ne se cherche que par son image : son nom seul est ambigu. */
const canComplete = ({ line }: DeckEntry, card: Card) =>
  !isCreation(card) &&
  lacksInfo(card) &&
  (line.section !== "tokens" || imageSource(card) === "scryfall");

/**
 * Un deck déjà enregistré ignore ce que l'application a appris depuis : type, netteté, coûts.
 * Il est complété à l'ouverture, sans toucher aux visuels ni aux quantités.
 */
async function completeInfo() {
  const cards = useDeckStore
    .getState()
    .entries.flatMap((entry) =>
      [entry.card, ...(entry.alternates ?? [])].filter(
        (card): card is Card => card !== null && canComplete(entry, card),
      ),
    );
  if (cards.length === 0) return;
  stopReading();
  current = new AbortController();
  const { signal } = current;
  useDeckStore.setState({ infoProgress: 0 });
  try {
    const complete = await findInfo(cards, {
      signal,
      onProgress: (infoProgress) => {
        if (!signal.aborted) useDeckStore.setState({ infoProgress });
      },
    });
    if (signal.aborted) return;
    const { entries } = useDeckStore.getState();
    const completed = entries.map((entry) => {
      const completeCard = (card: Card) => (canComplete(entry, card) ? complete(card) : card);
      const card = entry.card && completeCard(entry.card);
      const alternates = entry.alternates?.map(completeCard);
      return card === entry.card &&
        (alternates ?? []).every((each, index) => each === entry.alternates?.[index])
        ? entry
        : { ...entry, card, ...(alternates ? { alternates } : {}) };
    });
    if (completed.every((entry, index) => entry === entries[index])) return;
    useDeckStore.setState({ entries: completed });
    scheduleSave();
  } catch {
    // Hors ligne : le deck reste utilisable, et la lecture reprendra à la prochaine ouverture.
  } finally {
    if (!signal.aborted) useDeckStore.setState({ infoProgress: null });
  }
}

/** Dernière révision connue, pour rejeter une écriture en retard. */
let lastSavedRevision: number | undefined;
/** État en attente d'écriture ; seul le plus récent est gardé. */
let pendingSnapshot: Omit<ProjectSnapshot, "revision"> | null = null;
let saving = false;
/** Vrai jusqu'à ce qu'une écriture ait effacé les enregistrements d'avant la remise à zéro. */
let forgetting = false;

/** Le deck à l'écran, au format enregistré. */
export function snapshotFromState(
  state: Pick<DeckState, "text" | "status" | "entries" | "problems" | "printChoices">,
): StoredDeckSnapshot {
  return {
    version: PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    text: state.text,
    status: state.status === "ready" ? ("ready" as const) : ("idle" as const),
    entries: state.entries.map(
      ({ line, card, fallback, lastNonZero, makers, alternates, copyChoices, onlyFace }) => ({
        line,
        card,
        fallback,
        ...(lastNonZero !== undefined ? { lastNonZero } : {}),
        ...(makers ? { makers } : {}),
        ...(alternates ? { alternates } : {}),
        ...(copyChoices ? { copyChoices } : {}),
        ...(onlyFace !== undefined ? { onlyFace } : {}),
      }),
    ),
    problems: state.problems,
    printChoices: state.printChoices,
  };
}

let channel: BroadcastChannel | null | undefined;
function broadcastChannel(): BroadcastChannel | null {
  if (channel !== undefined) return channel;
  try {
    channel =
      typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("phyrexian-foundry");
    channel?.addEventListener("message", (event) => {
      const data = event.data as { type?: string; revision?: number } | null;
      if (data?.type === "project-changed" && typeof data.revision === "number") {
        if (lastSavedRevision === undefined || data.revision > lastSavedRevision) {
          useDeckStore.setState({ externalChange: true });
        }
      }
    });
  } catch {
    channel = null;
  }
  return channel;
}

async function flushPending() {
  if (saving || !pendingSnapshot) return;
  saving = true;
  const input = pendingSnapshot;
  pendingSnapshot = null;
  const forget = forgetting;
  const result = await projectStore.save(
    lastSavedRevision === undefined ? input : { ...input, baseRevision: lastSavedRevision },
    { forget },
  );
  saving = false;
  if (result.ok) {
    // Une remise à zéro demandée pendant cette écriture reste à faire.
    if (forget) forgetting = false;
    lastSavedRevision = result.revision;
    useDeckStore.setState({ saveState: "saved", saveCorrupt: false });
    broadcastChannel()?.postMessage({ type: "project-changed", revision: result.revision });
  } else if (result.reason === "stale") {
    // « blocked » reste affiché : il dit quoi faire, contrairement à « non enregistré ».
    const { saveState } = useDeckStore.getState();
    useDeckStore.setState({ saveState: saveState === "blocked" ? "blocked" : "unsaved" });
  } else {
    useDeckStore.setState({ saveState: result.reason === "blocked" ? "blocked" : "unavailable" });
  }
  // Un changement arrivé pendant l'écriture prend le pas, sans attendre.
  if (pendingSnapshot) void flushPending();
}

function scheduleSave() {
  const state = useDeckStore.getState();
  pendingSnapshot = snapshotFromState(state);
  useDeckStore.setState({ saveState: state.saveState === "saved" ? "unsaved" : state.saveState });
  void flushPending();
}

/** Vrai quand la liste a changé depuis la préparation des cartes affichées. */
export const isListChanged = ({ status, text, preparedText }: DeckState): boolean =>
  status === "ready" && text !== preparedText;

/** Un deck enregistré ne dit pas si sa liste a changé après la préparation : on compare. */
const preparedTextOf = ({ text, entries }: Pick<ProjectSnapshot, "text" | "entries">) =>
  matchesList(text, entries) ? text : null;

async function applyLoaded(snapshot: ProjectSnapshot): Promise<boolean> {
  printingsQueue.stop();
  lastSavedRevision = snapshot.revision;
  settleAll(snapshot.entries);
  useDeckStore.setState({
    text: snapshot.text,
    status: snapshot.status,
    preparedText: preparedTextOf(snapshot),
    entries: snapshot.entries,
    problems: snapshot.problems,
    printChoices:
      snapshot.printChoices ??
      defaultPrintChoices(snapshot.entries.map((entry) => ({ section: entry.line.section }))),
    saveState: "saved",
    saveCorrupt: false,
    externalChange: false,
    manualLines: [],
    deckSetUndo: null,
  });
  void completeInfo();
  return true;
}

async function loadStored() {
  // Écouter les autres onglets dès le chargement, sans attendre une sauvegarde.
  broadcastChannel();
  const result = await projectStore.load();
  if (result.kind === "ok") return applyLoaded(result.snapshot);
  if (result.kind === "corrupt") {
    useDeckStore.setState({ saveState: "unsaved", saveCorrupt: true });
    return false;
  }
  // Rien d'enregistré, ou rien de lu : ce qu'un autre onglet a écrit ne sera pas écrasé.
  lastSavedRevision ??= 0;
  if (result.kind !== "empty") useDeckStore.setState({ saveState: result.kind });
  return false;
}

export const useDeckStore = create<DeckState>((set) => ({
  text: "",
  status: "idle",
  searchProgress: 0,
  searchStep: null,
  infoProgress: null,
  tokenSearch: null,
  link: "",
  linkSite: null,
  linkError: null,
  preparedText: null,
  searchSince: 0,
  listOpen: true,
  entries: [],
  problems: [],
  printChoices: defaultPrintChoices(),
  pendingFocusLine: null,
  saveState: "unsaved",
  saveCorrupt: false,
  externalChange: false,
  resets: 0,
  manualLines: [],
  betterCount: 0,
  deckSetUndo: null,
  toggleList: () => set((state) => ({ listOpen: !state.listOpen })),
  setText: (text) => {
    set({ text });
    scheduleSave();
  },
  setLink: (link) => set({ link, linkError: null }),
  readLink: async (link): Promise<boolean> => {
    linkReading?.abort();
    linkReading = new AbortController();
    const { signal } = linkReading;
    const { site } = link;
    const before = useDeckStore.getState().text;
    set({ linkSite: site, linkError: null });
    let list: string;
    try {
      list = await readDeckLink(link, { signal });
    } catch (error) {
      if (signal.aborted) return false;
      // Le lien reste dans son champ, et les cartes déjà prêtes à l'écran.
      const reason = error instanceof DeckLinkError ? error.reason : "down";
      set({ linkSite: null, linkError: { site, reason } });
      return false;
    }
    if (signal.aborted) return false;
    set({ linkSite: null });
    // La personne a écrit dans la liste pendant la lecture : son texte reste.
    if (useDeckStore.getState().text !== before) return false;
    set({ text: list });
    void useDeckStore.getState().prepare(list);
    return true;
  },
  prepare: async (text, discover = true): Promise<void> => {
    // Un lien collé dans la liste passe dans son champ.
    const link = parseDeckLink(text);
    if (link) {
      set({ link: text.trim(), text: "" });
      await useDeckStore.getState().readLink(link);
      return;
    }
    stopReading();
    current = new AbortController();
    const { signal } = current;
    printingsQueue.stop();

    const { entries: lines, problems } = parseDecklist(text);
    const kept = reuseCards(lines, useDeckStore.getState().entries);
    // Une ligne gardée reste réglée sous son nouveau numéro. Une ligne nouvelle n'hérite de rien.
    const settled = lines.filter((_, index) => settledLines.has(kept[index]?.line.line ?? -1));
    settledLines.clear();
    for (const { line } of settled) settledLines.add(line);
    const { manualLines } = useDeckStore.getState();
    const manual = lines.filter((_, index) => manualLines.includes(kept[index]?.line.line ?? -1));
    set({
      status: "loading",
      searchSince: performance.now(),
      manualLines: manual.map(({ line }) => line),
      deckSetUndo: null,
      searchProgress: 0,
      searchStep: null,
      preparedText: text,
      problems,
      printChoices: defaultPrintChoices(lines),
      pendingFocusLine: null,
      entries: lines.map((line, index) => ({
        ...resizeCopies(kept[index] ?? { card: null, fallback: false }, line.quantity),
        line,
        ...(line.quantity > 0 ? { lastNonZero: line.quantity } : {}),
      })),
    });
    const added = lines.filter((_, index) => !kept[index]);
    const wanted = added.filter((line) => !isCreation(line));
    const own = added.filter(isCreation);
    try {
      const creations =
        own.length > 0 ? await (await import("../adapters/creations.ts")).readCreations() : [];
      const { results } =
        wanted.length > 0
          ? await findCards(await Promise.all(wanted.map(toRequest)), {
              signal,
              onStep: (searchStep) => {
                if (!signal.aborted) set({ searchStep });
              },
              onProgress: (searchProgress) => {
                if (!signal.aborted) set({ searchProgress });
              },
            })
          : { results: [] };
      if (signal.aborted) return;
      const found = new Map(wanted.map(({ line }, index) => [line, results[index]]));
      for (const wantedLine of wanted) {
        const { line, set: edition } = wantedLine;
        const isChosen = edition !== undefined && !unchosenTokens.has(editionKey(wantedLine));
        if (isChosen || found.get(line)?.flavor) settledLines.add(line);
      }
      // Les cartes gardées sont à l'écran pendant la recherche : leurs derniers changements restent.
      const entries = useDeckStore.getState().entries.map((entry) => {
        if (own.some(({ line }) => line === entry.line.line)) {
          const creation = creations.find(({ id }) => id === entry.line.number);
          return creation ? { ...entry, card: creationCard(creation) } : entry;
        }
        const result = found.get(entry.line.line);
        return result ? { ...entry, card: result.card, fallback: result.fallback } : entry;
      });
      set({ status: "ready", entries });
      scheduleSave();
      printingsQueue.startDeck(entries.map(cardToSearch), takeBetterPrinting);
      if (
        discover &&
        wanted.some((line) => line.section !== "tokens" && line.section !== "maybeboard") &&
        useDeckStore.getState().text === text &&
        entries.some((e) => e.card && !isInvented(e.card))
      )
        await useDeckStore.getState().addTokens(true);
    } catch {
      // Les cartes gardées restent affichées ; seules les lignes nouvelles ont échoué.
      if (!signal.aborted) set({ status: "error" });
    }
  },
  addCreation: (creation, quantity): Promise<void> => {
    const list = appendCreation(useDeckStore.getState().text, creation, quantity);
    set({ text: list });
    return useDeckStore.getState().prepare(list);
  },
  replaceMissing: (line, name, creation) => {
    const { entries, text, prepare } = useDeckStore.getState();
    const entry = entries.find((each) => each.line.line === line && each.line.name === name);
    if (!entry || entry.card) return false;
    const list = replaceWithCreation(text, line, creation, entry.line.quantity);
    set({ text: list });
    void prepare(list);
    return true;
  },
  addTokens: async (automatic = false) => {
    stopReading();
    current = new AbortController();
    const { signal } = current;
    set({ tokenSearch: { value: 0 } });
    try {
      const sources = useDeckStore
        .getState()
        .entries.flatMap(({ line, card }) =>
          card && !isInvented(card) && line.section !== "tokens" && line.section !== "maybeboard"
            ? [card]
            : [],
        );
      const { findDeckTokens } = await import("../adapters/deck-tokens.ts");
      if (signal.aborted) return;
      const tokens = await findDeckTokens(sources, {
        signal,
        onProgress: (value) => {
          if (!signal.aborted) set({ tokenSearch: { value } });
        },
      });
      if (signal.aborted) return;
      const { text, entries, prepare } = useDeckStore.getState();
      if (text !== useDeckStore.getState().preparedText) {
        set({ tokenSearch: null });
        return;
      }
      const missing = missingTokens(tokens, entries);
      if (missing.length > 0) {
        for (const token of missing) unchosenTokens.add(editionKey(token));
        const list = appendTokens(text, missing);
        set({ text: list });
        const choices = useDeckStore.getState().printChoices;
        const prepared = prepare(list, false);
        set({
          printChoices: {
            ...choices,
            tokens: choices.tokens || !entries.some(({ line }) => line.section === "tokens"),
          },
        });
        set({ tokenSearch: { added: missing.length } });
        await prepared;
        if (useDeckStore.getState().preparedText !== list) return;
      } else set({ tokenSearch: automatic ? null : { added: 0 } });
      if (useDeckStore.getState().status !== "ready") return;
      set((state) => ({ entries: withMakers(state.entries, tokens) }));
      scheduleSave();
    } catch {
      if (!signal.aborted) set({ tokenSearch: "failed" });
    }
  },
  setPrintChoice: (group, print) => {
    const before = useDeckStore.getState();
    if (before.printChoices[group] === print) return;
    set((state) => ({ printChoices: { ...state.printChoices, [group]: print } }));
    if (useDeckStore.getState().printChoices !== before.printChoices) scheduleSave();
  },
  setQuantity: (line, quantity) => {
    const before = useDeckStore.getState();
    set((state) => {
      const entry = state.entries.find((candidate) => candidate.line.line === line);
      if (!entry || entry.line.quantity === quantity) return state;
      const entries = state.entries.map((candidate) =>
        candidate.line.line === line
          ? {
              ...resizeCopies(candidate, quantity),
              line: { ...candidate.line, quantity },
              // La valeur à reprendre est celle juste avant le passage à 0.
              ...(quantity === 0 && candidate.line.quantity > 0
                ? { lastNonZero: candidate.line.quantity }
                : {}),
            }
          : candidate,
      );
      return {
        entries,
        pendingFocusLine: quantity === 0 ? line : state.pendingFocusLine,
      };
    });
    if (useDeckStore.getState().entries !== before.entries) scheduleSave();
  },
  chooseCard: (line, card) => {
    const before = useDeckStore.getState();
    settledLines.add(line);
    set((state) => ({
      entries: chooseCard(state.entries, line, card),
      manualLines: [...state.manualLines, line],
    }));
    if (useDeckStore.getState().entries !== before.entries) scheduleSave();
  },
  chooseCopyCard: (line, copy, card) => {
    const before = useDeckStore.getState().entries;
    settledLines.add(line);
    const entries = before.map((entry) =>
      entry.line.line === line ? chooseCopyCard(entry, copy, card) : entry,
    );
    if (entries.every((entry, index) => entry === before[index])) return;
    set((state) => ({ entries, manualLines: [...state.manualLines, line] }));
    scheduleSave();
  },
  setOnlyFace: (line, onlyFace) => {
    set((state) => ({
      entries: state.entries.map((entry) => {
        if (entry.line.line !== line) return entry;
        const { onlyFace: _onlyFace, ...rest } = entry;
        return onlyFace === undefined ? rest : { ...rest, onlyFace };
      }),
    }));
    scheduleSave();
  },
  setCommanders: (lines) => {
    const { text, entries, preparedText } = useDeckStore.getState();
    set({
      ...withCommanders({ text, entries }, lines),
      preparedText: preparedText === null ? null : markCommanders(preparedText, lines),
    });
    scheduleSave();
  },
  removeCard: (line) => {
    const { entries, problems, text, preparedText, status, prepare, manualLines, deckSetUndo } =
      useDeckStore.getState();
    const index = entries.findIndex((entry) => entry.line.line === line);
    const removed = entries[index];
    if (!removed) return;
    // Une liste modifiée depuis ne perd que la ligne de cette carte, où qu'elle soit maintenant.
    const written = text === preparedText ? line : findLine(text, removed.line);
    const prepared = preparedText === null ? null : removeLine(preparedText, line);
    const shift = (each: number) => (each > line ? each - 1 : each);
    // La carte suivante prend ce numéro : elle ne doit pas hériter du réglage de la carte retirée.
    const settled = [...settledLines].filter((each) => each !== line).map(shift);
    settledLines.clear();
    for (const each of settled) settledLines.add(each);
    const neighbor = entries[index + 1] ?? entries[index - 1];
    const isEmpty = !neighbor && problems.length === 0;
    if (isEmpty) stopReading();
    set({
      text: written === undefined ? text : removeLine(text, written),
      preparedText: prepared,
      entries: entries
        .filter((entry) => entry !== removed)
        .map((entry) => ({ ...entry, line: { ...entry.line, line: shift(entry.line.line) } })),
      problems: problems.map((problem) => ({ ...problem, line: shift(problem.line) })),
      manualLines: manualLines.filter((each) => each !== line).map(shift),
      deckSetUndo:
        deckSetUndo
          ?.filter((saved) => saved.line !== line)
          .map((saved) => ({ ...saved, line: shift(saved.line) })) ?? null,
      pendingFocusLine: neighbor ? shift(neighbor.line.line) : 0,
      // Plus rien à montrer : on revient au départ, avec le champ sous les yeux.
      ...(isEmpty ? { status: "idle" as const, preparedText: null, listOpen: true } : {}),
    });
    scheduleSave();
    // La recherche en cours connaît les anciens numéros : elle repart avec les cartes restantes.
    if (status === "loading" && prepared !== null && !isEmpty) void prepare(prepared);
  },
  clearPendingFocus: () => set({ pendingFocusLine: null }),
  loadProject: async () => {
    // Au premier chargement seulement : un état déjà saisi n'est jamais écrasé.
    const state = useDeckStore.getState();
    if (state.text !== "" || state.entries.length > 0) return;
    await loadStored();
  },
  reloadExternal: async () => {
    await loadStored();
  },
  openDeck: (snapshot) => {
    // Une recherche en cours concerne l'ancien deck.
    stopReading();
    printingsQueue.stop();
    settleAll(snapshot.entries);
    set({
      text: snapshot.text,
      link: "",
      status: snapshot.status,
      preparedText: preparedTextOf(snapshot),
      entries: snapshot.entries,
      problems: snapshot.problems,
      printChoices:
        snapshot.printChoices ??
        defaultPrintChoices(snapshot.entries.map((entry) => ({ section: entry.line.section }))),
      pendingFocusLine: null,
      saveState: "unsaved",
      manualLines: [],
      deckSetUndo: null,
    });
    scheduleSave();
    void completeInfo();
  },
  readEditions: () => {
    if (usePrintingsStore.getState().deck.length > 0) return;
    const { entries } = useDeckStore.getState();
    printingsQueue.startDeck(entries.map(cardToSearch), takeBetterPrinting);
  },
  applyDeckSet: (code, keepChosen) => {
    const { entries, manualLines } = useDeckStore.getState();
    const { changes } = planDeckSet(entries, knownPrintings, code, {
      keepChosen,
      manualLines: new Set(manualLines),
    });
    if (changes.length === 0) return;
    // La suite de la recherche des éditions ne les change plus.
    for (const { line } of changes) settledLines.add(line);
    set({
      entries: changes.reduce((all, { line, card }) => chooseCard(all, line, card), entries),
      deckSetUndo: saveVisuals(
        entries,
        changes.map(({ line }) => line),
      ),
      // Une extension posée d'un coup n'est pas un choix carte par carte : une autre peut la remplacer.
      manualLines: manualLines.filter((each) => !changes.some(({ line }) => line === each)),
    });
    scheduleSave();
  },
  randomDeck: (keepChosen) => {
    const { entries, manualLines, deckSetUndo } = useDeckStore.getState();
    const changes = planRandom(entries, knownPrintings, {
      keepChosen,
      manualLines: new Set(manualLines),
      drawn: new Set(deckSetUndo?.map(({ line }) => line)),
    });
    if (changes.length === 0) return;
    const lines = changes.map(({ line }) => line);
    for (const line of lines) settledLines.add(line);
    set({
      entries: changes.reduce(
        (all, { line, cards: [first, ...others] }) =>
          others.reduce(
            (drawn, card, index) =>
              drawn.map((entry) =>
                entry.line.line === line ? chooseCopyCard(entry, index + 1, card) : entry,
              ),
            first ? chooseCard(all, line, first) : all,
          ),
        entries,
      ),
      deckSetUndo: saveVisuals(entries, lines),
      manualLines: manualLines.filter((each) => !lines.includes(each)),
    });
    scheduleSave();
  },
  undoDeckSet: () => {
    const { entries, deckSetUndo } = useDeckStore.getState();
    if (!deckSetUndo) return;
    set({ entries: restoreVisuals(entries, deckSetUndo), deckSetUndo: null });
    scheduleSave();
  },
  reset: () => {
    stopReading();
    printingsQueue.clear();
    settledLines.clear();
    forgetImageSizes();
    usePrintStore.getState().reset();
    void useBackStore.getState().clear();
    set((state) => ({
      text: "",
      link: "",
      status: "idle",
      searchProgress: 0,
      searchStep: null,
      preparedText: null,
      entries: [],
      problems: [],
      printChoices: defaultPrintChoices(),
      pendingFocusLine: null,
      externalChange: false,
      resets: state.resets + 1,
      manualLines: [],
      deckSetUndo: null,
    }));
    forgetting = true;
    scheduleSave();
  },
}));
