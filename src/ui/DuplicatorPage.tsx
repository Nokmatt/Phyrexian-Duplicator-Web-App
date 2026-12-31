import type { FormEvent } from "react";
import { useEffect } from "react";
import { type DeckEntry, useDeckStore } from "../app/deck-store.ts";
import type { DeckProblem } from "../domain/decklist.ts";
import { isPrintGroup } from "../domain/project.ts";
import { totalQuantity } from "../domain/quantity.ts";
import { useTexts } from "../i18n/language.ts";
import { CardTile } from "./CardTile.tsx";
import styles from "./DuplicatorPage.module.css";
import { ExportPanel } from "./ExportPanel.tsx";
import { SaveStatus } from "./SaveStatus.tsx";

export function DuplicatorPage() {
  const loadProject = useDeckStore((state) => state.loadProject);
  useEffect(() => {
    void loadProject();
  }, [loadProject]);
  return (
    <div className={styles.page}>
      <DeckForm />
      <Results />
    </div>
  );
}

function DeckForm() {
  const texts = useTexts().duplicator;
  const { text, setText, prepare } = useDeckStore();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void prepare(text);
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.label} htmlFor="deck-list">
        {texts.listLabel}
      </label>
      <p className={styles.hint} id="deck-list-hint">
        {texts.listHint}
      </p>
      <textarea
        className={styles.list}
        id="deck-list"
        aria-describedby="deck-list-hint"
        rows={12}
        spellCheck={false}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <button type="submit" data-variant="primary">
        {texts.prepare}
      </button>
      <SaveStatus />
    </form>
  );
}

function Results() {
  const texts = useTexts().duplicator;
  const exportTexts = useTexts().export;
  const {
    status,
    entries,
    problems,
    pendingFocusLine,
    clearPendingFocus,
    printChoices,
    setPrintChoice,
  } = useDeckStore();
  const found = entries.filter(({ card }) => card !== null);
  const ready = found.filter(({ line }) => line.quantity > 0);
  const removed = found.filter(({ line }) => line.quantity === 0);
  const isPrinted = ({ line }: DeckEntry) =>
    !isPrintGroup(line.section) || printChoices[line.section];
  const printable = ready.filter(isPrinted);
  const missing = status === "ready" ? entries.filter(({ card }) => !card) : [];
  const fallbacks =
    status === "ready" ? entries.filter(({ card, fallback }) => card && fallback) : [];
  const count = totalQuantity(printable.map(({ line }) => line.quantity));
  const nothingToPrint = status === "ready" && found.length > 0 && count === 0;

  // Une carte passée à 0 change de section : le focus suit son bouton de réintégration,
  // et une réintégration rend le focus au bouton + de la tuile.
  useEffect(() => {
    if (pendingFocusLine === null) return;
    const target = document.querySelector<HTMLElement>(`[data-focus-line="${pendingFocusLine}"]`);
    target?.focus();
    clearPendingFocus();
  }, [pendingFocusLine, clearPendingFocus, found]);

  const messages = {
    idle: texts.empty,
    loading: texts.loading,
    ready: nothingToPrint
      ? ready.length > 0
        ? texts.noGroupToPrint
        : texts.noCardsToPrint
      : entries.length > 0
        ? texts.ready(count)
        : texts.nothingToPrepare,
    error: "",
  };

  return (
    <section className={styles.results} aria-label={texts.results}>
      <p className={styles.status} role="status">
        {messages[status]}
      </p>
      {status === "error" && (
        <p className={styles.error} role="alert">
          {texts.unavailable}
        </p>
      )}
      <Problems missing={missing} problems={problems} />
      <ProblemList
        title={texts.fallbackTitle}
        items={fallbacks.map(({ line }) => ({
          line: line.line,
          text: `${line.name} (${texts.fallbackNote})`,
        }))}
      />
      {status === "ready" && printable.length > 0 && (
        <ExportPanel
          entries={printable.map(({ line, card }) => ({
            quantity: line.quantity,
            faces: (card as NonNullable<typeof card>).faces,
          }))}
          missingCount={missing
            .filter(isPrinted)
            .reduce((total, { line }) => total + line.quantity, 0)}
        />
      )}
      {nothingToPrint && (
        <div className={styles.panel}>
          <h2>{exportTexts.title}</h2>
          <button data-variant="primary" disabled type="button">
            {exportTexts.create}
          </button>
        </div>
      )}
      {status === "loading" && (
        <ul className={styles.grid} aria-hidden="true">
          {entries.map(({ line }) => (
            <li className={styles.tile} key={line.line}>
              <div className={styles.band}>{line.name}</div>
              <div className={styles.art} />
            </li>
          ))}
        </ul>
      )}
      {ready.length > 0 &&
        (["commander", "main", "companion", "sideboard", "maybeboard", "tokens"] as const).map(
          (section) => {
            const group = ready.filter(({ line }) => line.section === section);
            if (group.length === 0) return null;
            return (
              <div className={styles.group} key={section}>
                <div className={styles.groupHeading}>
                  <h2>{texts.sections[section]}</h2>
                  {isPrintGroup(section) && (
                    <label>
                      <input
                        checked={printChoices[section]}
                        onChange={(event) => setPrintChoice(section, event.target.checked)}
                        type="checkbox"
                      />
                      {texts.printAlso(texts.sections[section])}
                    </label>
                  )}
                </div>
                <ul className={styles.grid}>
                  {group.map(({ line, card }) => (
                    <CardTile
                      card={card as NonNullable<typeof card>}
                      key={line.line}
                      line={line.line}
                      quantity={line.quantity}
                    />
                  ))}
                </ul>
              </div>
            );
          },
        )}
      {removed.length > 0 && <RemovedList removed={removed} />}
    </section>
  );
}

function RemovedList({ removed }: { removed: DeckEntry[] }) {
  const texts = useTexts().duplicator;
  const restoreQuantity = useDeckStore((state) => state.restoreQuantity);
  return (
    <div className={styles.problems}>
      <h2>{texts.removedTitle}</h2>
      <ul>
        {removed.map(({ line }) => (
          <li key={line.line}>
            <span>{line.name}</span>{" "}
            <button
              data-focus-line={line.line}
              onClick={() => restoreQuantity(line.line)}
              type="button"
            >
              {texts.restore(line.name)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Problems({ missing, problems }: { missing: DeckEntry[]; problems: DeckProblem[] }) {
  const texts = useTexts().duplicator;
  return (
    <>
      <ProblemList
        title={texts.missingTitle}
        items={missing.map(({ line }) => ({ line: line.line, text: line.name }))}
      />
      <ProblemList
        title={texts.problemsTitle}
        items={problems.map(({ line, text, reason }) => ({
          line,
          text: text.trim() ? `${text.trim()} (${texts.reasons[reason]})` : texts.reasons[reason],
        }))}
      />
    </>
  );
}

function ProblemList({ title, items }: { title: string; items: { line: number; text: string }[] }) {
  const texts = useTexts().duplicator;
  if (items.length === 0) return null;
  return (
    <div className={styles.problems}>
      <h2>{title}</h2>
      <ul>
        {items.map(({ line, text }) => (
          <li key={line}>{texts.line(line, text)}</li>
        ))}
      </ul>
    </div>
  );
}
