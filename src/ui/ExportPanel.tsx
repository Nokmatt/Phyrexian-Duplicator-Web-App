import { useCallback, useEffect, useRef, useState } from "react";
import { createPdf, PdfError } from "../adapters/pdf-client.ts";
import { useBackStore } from "../app/back-store.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { usePrintStore } from "../app/print-store.ts";
import { type CardFace, HELPER_MISSING } from "../domain/card.ts";
import { deckCounts, pdfFileName } from "../domain/project.ts";
import { listSurfaces, MASSICOT, planPages, printProblems } from "../domain/sheet.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./ExportPanel.module.css";
import { ActionIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";
import { PrintOptions, PrintProblems } from "./PrintOptions.tsx";

const MODES = ["massicot", "custom"] as const;
/** Délai laissé au navigateur pour lire le fichier avant de libérer sa mémoire. */
const RELEASE_DELAY_MS = 10_000;
/** Raison d'arrêt : la liste n'est plus celle du PDF en cours. */
const LIST_CHANGED = "list-changed";
/** Raison d'arrêt : un meilleur visuel est arrivé, un autre PDF part aussitôt avec lui. */
const RESTARTED = "restarted";

type Job =
  | { state: "idle" | "stopped" | "changed" | "failedHelper" }
  | { state: "failed"; cardName?: string | undefined }
  | { state: "done"; url: string; tab: "opened" | "blocked" | "none" }
  | { state: "running"; done: number; total: number };
type Props = {
  entries: { quantity: number; faces: CardFace[] }[];
  missingCount: number;
  /** La liste a changé depuis la préparation : ce PDF n'aurait pas les bonnes cartes. */
  isStale: boolean;
};

function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}

/** Faux si le navigateur a bloqué l'onglet : il le fait souvent quand le clic date de plus de 5 s. */
const openInTab = (url: string): boolean => window.open(url, "_blank") !== null;

export function ExportPanel({ entries, missingCount, isStale }: Props) {
  const texts = useTexts().export;
  const { mode, custom, setMode } = usePrintStore();
  const settings = mode === "custom" ? custom : MASSICOT;
  const { url: backUrl, load: loadBack } = useBackStore();
  useEffect(() => void loadBack(), [loadBack]);
  const problems = printProblems(settings);
  const isBlocked = isStale || problems.length > 0;
  const [optionsOpen, setOptionsOpen] = useState(true);
  const [job, setJob] = useState<Job>({ state: "idle" });
  const controller = useRef<AbortController | null>(null);
  /** Dernier PDF créé, gardé en mémoire pour l'onglet et le bouton « Ouvrir le PDF ». */
  const fileUrl = useRef<string | null>(null);
  const releaseFile = useCallback(() => {
    const url = fileUrl.current;
    fileUrl.current = null;
    if (url) setTimeout(() => URL.revokeObjectURL(url), RELEASE_DELAY_MS);
  }, []);
  // Une nouvelle liste retire ce panneau : l'export en cours s'arrête avec lui.
  useEffect(
    () => () => {
      controller.current?.abort();
      releaseFile();
    },
    [releaseFile],
  );
  const fingerprint = JSON.stringify([
    settings,
    backUrl,
    entries.map(({ quantity, faces }) => [quantity, faces.map((face) => face.originalUrl)]),
  ]);
  const betterCount = useDeckStore((state) => state.betterCount);
  const seen = useRef({ fingerprint, betterCount });

  const pages =
    problems.length > 0
      ? []
      : planPages(
          entries,
          settings,
          backUrl ? { imageUrl: backUrl, previewUrl: backUrl } : undefined,
        );
  const sheets = settings.duplex ? pages.length / 2 : pages.length;
  const cardCount = entries.reduce((total, { quantity }) => total + quantity, 0);
  const deck = deckCounts(useDeckStore((state) => state.entries));
  const isRunning = job.state === "running";
  /** L'image en cours de téléchargement : elles se suivent dans l'ordre des pages. */
  const describeJob = (done: number, total: number) => {
    const urls = new Set(
      pages.flatMap(({ placements }) => placements.map(({ imageUrl }) => imageUrl)),
    );
    const next = [...urls][done];
    const name = entries
      .flatMap(({ faces }) => faces)
      .find(({ originalUrl }) => originalUrl === next)?.name;
    const step = done === total ? texts.assembling : name;
    return [texts.progress(done, total), ...(step ? [step] : [])].join(" · ");
  };

  const create = async () => {
    // Vérifié ici et non sur l'affichage : un double clic arrive avant le nouveau rendu.
    if (controller.current || isBlocked) return;
    const current = new AbortController();
    controller.current = current;
    const { signal } = current;
    const total = new Set(
      pages.flatMap(({ placements }) => placements.map(({ imageUrl }) => imageUrl)),
    ).size;
    setJob({ state: "running", done: 0, total });
    try {
      const pdf = await createPdf(
        pages,
        (done, total) => {
          if (!signal.aborted) setJob({ state: "running", done, total });
        },
        signal,
        settings.light,
      );
      if (signal.aborted) return;
      releaseFile();
      const url = URL.createObjectURL(pdf);
      fileUrl.current = url;
      // Un navigateur réglé pour ne pas afficher les PDF les téléchargerait une seconde fois.
      const tab = !navigator.pdfViewerEnabled ? "none" : openInTab(url) ? "opened" : "blocked";
      download(url, pdfFileName(useDeckStore.getState().text));
      setJob({ state: "done", url, tab });
    } catch (error) {
      if (signal.reason === RESTARTED) return;
      if (signal.aborted) {
        setJob({ state: signal.reason === LIST_CHANGED ? "changed" : "stopped" });
      } else {
        const noHelper = error instanceof Error && error.message === HELPER_MISSING;
        const imageUrl = error instanceof PdfError ? error.imageUrl : undefined;
        const cardName = entries
          .flatMap(({ faces }) => faces)
          .find(({ originalUrl }) => originalUrl === imageUrl)?.name;
        setJob(noHelper ? { state: "failedHelper" } : { state: "failed", cardName });
      }
    } finally {
      // Un PDF relancé a déjà pris la place de celui-ci.
      if (controller.current === current) controller.current = null;
    }
  };

  // Un changement de liste ou de réglage rend périmés un PDF « prêt » et un PDF en cours de création.
  // Venu de la lecture des éditions, il ne demande rien à la personne : la création repart seule.
  useEffect(() => {
    const before = seen.current;
    seen.current = { fingerprint, betterCount };
    if (before.fingerprint === fingerprint) return;
    if (controller.current && before.betterCount !== betterCount && !isBlocked) {
      controller.current.abort(RESTARTED);
      controller.current = null;
      void create();
      return;
    }
    controller.current?.abort(LIST_CHANGED);
    setJob((current) => (current.state === "done" ? { state: "idle" } : current));
  });

  const messages = {
    idle: "",
    running: texts.running,
    done:
      job.state === "done" && job.tab === "blocked"
        ? `${texts.done} ${texts.tabBlocked}`
        : texts.done,
    stopped: texts.stopped,
    changed: texts.changed,
    failed: "",
    failedHelper: "",
  };

  return (
    <section aria-label={texts.title} className={styles.panel}>
      <div className={styles.detail}>
        {isRunning ? (
          <div className={styles.loading}>
            <LoadingBar
              detail={describeJob(job.done, job.total)}
              label={texts.running}
              value={job.total > 0 ? job.done / job.total : 0}
            />
          </div>
        ) : (
          <>
            <span>{texts.deck(deck.cards, deck.multiples, deck.tokens)}</span>
            <span>{texts.summary(cardCount, listSurfaces(entries).length, sheets)}</span>
          </>
        )}
        <span aria-live="polite">{messages[job.state]}</span>
      </div>

      <fieldset className={styles.modes} disabled={isRunning}>
        <legend>{texts.profile}</legend>
        {MODES.map((value) => (
          <label key={value} title={texts.profiles[value]}>
            <input
              aria-label={texts.profiles[value]}
              checked={mode === value}
              name="print-profile"
              onChange={() => {
                setMode(value);
                setOptionsOpen(true);
              }}
              type="radio"
              value={value}
            />
            {texts.profileNames[value]}
          </label>
        ))}
      </fieldset>
      {mode === "custom" && (
        <button
          aria-controls="print-options"
          aria-expanded={optionsOpen}
          onClick={() => setOptionsOpen(!optionsOpen)}
          type="button"
        >
          {optionsOpen ? texts.hideOptions : texts.showOptions}
        </button>
      )}
      {job.state === "done" && job.tab !== "none" && (
        <button onClick={() => openInTab(job.url)} type="button">
          {texts.open}
        </button>
      )}
      {isRunning && (
        <button onClick={() => controller.current?.abort()} type="button">
          {texts.stop}
        </button>
      )}
      {/* aria-disabled et non disabled : le focus du clavier reste sur le bouton. */}
      <button
        aria-disabled={isRunning || isBlocked}
        data-variant={isStale ? undefined : "primary"}
        onClick={create}
        type="button"
      >
        <ActionIcon action="pdf" />
        {texts.create}
      </button>

      {missingCount > 0 && <p className={styles.note}>{texts.missing(missingCount)}</p>}
      {(job.state === "failed" || job.state === "failedHelper") && (
        <p className={styles.note} role="alert">
          {job.state === "failed" && job.cardName
            ? texts.failedCard(job.cardName)
            : texts[job.state]}
        </p>
      )}
      {/* Hors du panneau : un réglage impossible reste expliqué quand le panneau est replié. */}
      <PrintProblems problems={problems} />
      {mode === "custom" && optionsOpen && (
        <PrintOptions disabled={isRunning} pages={pages} problems={problems} />
      )}
    </section>
  );
}
