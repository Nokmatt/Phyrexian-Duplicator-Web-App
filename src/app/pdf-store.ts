import { create } from "zustand";
import { createPdf, PdfError } from "../adapters/pdf-client.ts";
import { projectStore } from "../adapters/project-store.ts";
import { type CardFace, HELPER_MISSING } from "../domain/card.ts";
import { printRuns } from "../domain/copies.ts";
import { printedFaces } from "../domain/faces.ts";
import { isPrintGroup, type PrintChoices, pdfFileName } from "../domain/project.ts";
import { MASSICOT, planPages, printProblems } from "../domain/sheet.ts";
import { useBackStore } from "./back-store.ts";
import { type DeckEntry, isListChanged, snapshotFromState, useDeckStore } from "./deck-store.ts";
import { usePrintStore } from "./print-store.ts";

/** Délai laissé au navigateur pour lire le fichier avant de libérer sa mémoire. */
const RELEASE_DELAY_MS = 10_000;
/** Raison d'arrêt : la liste n'est plus celle du PDF en cours. */
const LIST_CHANGED = "list-changed";
/** Raison d'arrêt : un meilleur visuel est arrivé, un autre PDF part aussitôt avec lui. */
const RESTARTED = "restarted";

export type PdfJob =
  | { state: "idle" | "stopped" | "changed" | "failedHelper" }
  | { state: "failed"; cardName?: string | undefined }
  | { state: "done"; url: string; tab: "opened" | "blocked" | "none" }
  /** `name` : la carte en cours. Absent à la fin, pendant l'assemblage. */
  | { state: "running"; done: number; total: number; name?: string | undefined; since: number };

export type PrintedEntry = { quantity: number; faces: CardFace[] };

export const isPrinted = ({ line }: DeckEntry, printChoices: PrintChoices) =>
  !isPrintGroup(line.section) || printChoices[line.section];

/** Ce qui part à l'impression, exemplaires et faces compris. */
export const printedEntries = (entries: DeckEntry[], printChoices: PrintChoices): PrintedEntry[] =>
  entries
    .filter((entry) => entry.card && entry.line.quantity > 0 && isPrinted(entry, printChoices))
    .flatMap((entry) =>
      printRuns(entry, entry.line.quantity).map(({ quantity, card }) => ({
        quantity,
        faces: printedFaces(card, entry.onlyFace).map(({ face }) => face),
      })),
    );

function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}

/** Faux si le navigateur a bloqué l'onglet : il le fait souvent quand le clic date de plus de 5 s. */
export const openInTab = (url: string): boolean => window.open(url, "_blank") !== null;

/** Le PDF que donneraient la liste et les réglages en ce moment. */
function currentPlan() {
  const deck = useDeckStore.getState();
  const { mode, custom } = usePrintStore.getState();
  const { url: backUrl } = useBackStore.getState();
  const settings = mode === "custom" ? custom : MASSICOT;
  const entries = deck.status === "ready" ? printedEntries(deck.entries, deck.printChoices) : [];
  return {
    settings,
    backUrl,
    entries,
    betterCount: deck.betterCount,
    isBlocked: entries.length === 0 || isListChanged(deck) || printProblems(settings).length > 0,
    fingerprint: JSON.stringify([
      settings,
      backUrl,
      entries.map(({ quantity, faces }) => [quantity, faces.map((face) => face.originalUrl)]),
    ]),
  };
}

type PdfState = {
  job: PdfJob;
  start: () => void;
  stop: () => void;
};

/** Hors de l'écran : changer d'onglet n'arrête pas la création. */
export const usePdfStore = create<PdfState>()((set, get) => {
  let controller: AbortController | null = null;
  let seen = { fingerprint: "", betterCount: 0 };

  const releaseFile = () => {
    const { job } = get();
    if (job.state === "done") setTimeout(() => URL.revokeObjectURL(job.url), RELEASE_DELAY_MS);
  };

  async function run(since: number) {
    const { settings, backUrl, entries, fingerprint, betterCount, isBlocked } = currentPlan();
    if (isBlocked) return;
    releaseFile();
    const own = new AbortController();
    controller = own;
    seen = { fingerprint, betterCount };
    const { signal } = own;
    const pages = planPages(
      entries,
      settings,
      backUrl ? { imageUrl: backUrl, previewUrl: backUrl } : undefined,
    );
    // Les images se téléchargent dans l'ordre des pages, une seule fois chacune.
    const urls = [...new Set(pages.flatMap(({ placements }) => placements.map((p) => p.imageUrl)))];
    const faces = entries.flatMap((entry) => entry.faces);
    const nameOf = (url: string | undefined) =>
      faces.find(({ originalUrl }) => originalUrl === url)?.name;
    const show = (done: number, total: number) =>
      set({ job: { state: "running", done, total, name: nameOf(urls[done]), since } });
    show(0, urls.length);
    try {
      const pdf = await createPdf(
        pages,
        (done, total) => {
          if (!signal.aborted) show(done, total);
        },
        signal,
        settings.light,
      );
      const deck = useDeckStore.getState();
      const savedName = await projectStore.savedName(snapshotFromState(deck));
      const fileName = pdfFileName(deck.text, savedName, deck.entries);
      if (signal.aborted) return;
      const url = URL.createObjectURL(pdf);
      // Un navigateur réglé pour ne pas afficher les PDF les téléchargerait une seconde fois.
      const tab = !navigator.pdfViewerEnabled ? "none" : openInTab(url) ? "opened" : "blocked";
      download(url, fileName);
      set({ job: { state: "done", url, tab } });
    } catch (error) {
      if (signal.reason === RESTARTED) return;
      if (signal.aborted) {
        set({ job: { state: signal.reason === LIST_CHANGED ? "changed" : "stopped" } });
      } else if (error instanceof Error && error.message === HELPER_MISSING) {
        set({ job: { state: "failedHelper" } });
      } else {
        const cardName = nameOf(error instanceof PdfError ? error.imageUrl : undefined);
        set({ job: { state: "failed", cardName } });
      }
    } finally {
      // Un PDF relancé a déjà pris la place de celui-ci.
      if (controller === own) controller = null;
    }
  }

  /**
   * Un changement de liste ou de réglage rend périmés un PDF « prêt » et un PDF en cours de création.
   * Venu de la lecture des éditions, il ne demande rien à la personne : la création repart seule.
   */
  const check = () => {
    const { job } = get();
    if (job.state === "idle") return;
    // Une autre liste se prépare : ce qui est arrivé au PDF de l'ancienne ne la concerne plus.
    if (job.state !== "running" && useDeckStore.getState().status === "loading") {
      releaseFile();
      set({ job: { state: "idle" } });
      return;
    }
    if (job.state !== "running" && job.state !== "done") return;
    const { fingerprint, betterCount, isBlocked } = currentPlan();
    const before = seen;
    seen = { fingerprint, betterCount };
    if (before.fingerprint === fingerprint) return;
    if (job.state === "done") {
      releaseFile();
      set({ job: { state: "idle" } });
    } else if (before.betterCount !== betterCount && !isBlocked) {
      controller?.abort(RESTARTED);
      controller = null;
      void run(job.since);
    } else controller?.abort(LIST_CHANGED);
  };
  useDeckStore.subscribe(check);
  usePrintStore.subscribe(check);
  useBackStore.subscribe(check);

  return {
    job: { state: "idle" },
    // Un double clic arrive avant le nouvel affichage : une seule création à la fois.
    start: () => {
      if (!controller) void run(performance.now());
    },
    stop: () => controller?.abort(),
  };
});
