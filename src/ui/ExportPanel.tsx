import { lazy, Suspense, useEffect, useState } from "react";
import { useBackStore } from "../app/back-store.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { openInTab, type PrintedEntry, usePdfStore } from "../app/pdf-store.ts";
import { usePrintStore } from "../app/print-store.ts";
import { deckCounts } from "../domain/project.ts";
import { listSurfaces, MASSICOT, planPages, printProblems } from "../domain/sheet.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./ExportPanel.module.css";
import { ActionIcon } from "./icons.tsx";
import { PdfProgress } from "./PdfProgress.tsx";
import { PrintOptions, PrintProblems } from "./PrintOptions.tsx";

/** À part : la page s'ouvre sans attendre cette liste. */
const CommanderPicker = lazy(async () => ({
  default: (await import("./CommanderPicker.tsx")).CommanderPicker,
}));
const MODES = ["massicot", "custom"] as const;
type Props = {
  entries: PrintedEntry[];
  missingCount: number;
  /** La liste a changé depuis la préparation : ce PDF n'aurait pas les bonnes cartes. */
  isStale: boolean;
};

export function ExportPanel({ entries, missingCount, isStale }: Props) {
  const texts = useTexts().export;
  const { mode, custom, setMode } = usePrintStore();
  const settings = mode === "custom" ? custom : MASSICOT;
  const { url: backUrl, load: loadBack } = useBackStore();
  useEffect(() => void loadBack(), [loadBack]);
  const problems = printProblems(settings);
  const isBlocked = isStale || problems.length > 0;
  const [optionsOpen, setOptionsOpen] = useState(true);
  const { job, start, stop } = usePdfStore();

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
  const cards = useDeckStore((state) => state.entries);
  const setCommanders = useDeckStore((state) => state.setCommanders);
  const deck = deckCounts(cards);
  const isRunning = job.state === "running";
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
            <PdfProgress job={job} />
          </div>
        ) : (
          <>
            <span>{texts.deck(deck.cards, deck.multiples, deck.tokens)}</span>
            <span>{texts.summary(cardCount, listSurfaces(entries).length, sheets)}</span>
          </>
        )}
        <span aria-live="polite">{messages[job.state]}</span>
      </div>

      <span className={styles.commander}>
        <Suspense fallback={null}>
          <CommanderPicker entries={cards} onChoose={setCommanders} />
        </Suspense>
      </span>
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
        <button onClick={stop} type="button">
          {texts.stop}
        </button>
      )}
      {/* aria-disabled et non disabled : le focus du clavier reste sur le bouton. */}
      <button
        aria-disabled={isRunning || isBlocked}
        data-variant={isStale ? undefined : "primary"}
        onClick={start}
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
