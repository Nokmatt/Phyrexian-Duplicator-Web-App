import type { FormEvent } from "react";
import { type DeckEntry, useDeckStore } from "../app/deck-store.ts";
import type { Card } from "../domain/card.ts";
import type { DeckProblem } from "../domain/decklist.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./DuplicatorPage.module.css";
import { ExportPanel } from "./ExportPanel.tsx";

export function DuplicatorPage() {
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
    </form>
  );
}

function Results() {
  const texts = useTexts().duplicator;
  const { status, entries, problems } = useDeckStore();
  const ready = entries.flatMap(({ line, card }) => (card ? [{ line, card }] : []));
  const missing = status === "ready" ? entries.filter(({ card }) => !card) : [];
  const fallbacks =
    status === "ready" ? entries.filter(({ card, fallback }) => card && fallback) : [];
  const count = ready.reduce((total, { line }) => total + line.quantity, 0);

  const messages = {
    idle: texts.empty,
    loading: texts.loading,
    ready: entries.length > 0 ? texts.ready(count) : texts.nothingToPrepare,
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
      {status === "ready" && ready.length > 0 && (
        <ExportPanel
          entries={ready.map(({ line, card }) => ({ quantity: line.quantity, faces: card.faces }))}
          missingCount={missing.reduce((total, { line }) => total + line.quantity, 0)}
        />
      )}
      {status === "loading" && (
        <ul className={styles.grid} aria-hidden="true">
          {entries.map(({ line }) => (
            <li className={styles.placeholder} key={line.line} />
          ))}
        </ul>
      )}
      {ready.length > 0 && (
        <ul className={styles.grid}>
          {ready.map(({ line, card }) => (
            <CardTile card={card} key={line.line} quantity={line.quantity} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CardTile({ card, quantity }: { card: Card; quantity: number }) {
  const texts = useTexts().duplicator;
  return (
    <li className={styles.tile} data-faces={card.faces.length}>
      <div className={styles.faces}>
        {card.faces.map((face) => (
          <img
            alt={face.name}
            height={680}
            key={face.previewUrl}
            loading="lazy"
            src={face.previewUrl}
            width={488}
          />
        ))}
      </div>
      <p className={styles.caption}>
        <span>{card.name}</span>
        <span className={styles.quantity}>
          <span className={styles.srOnly}>{texts.quantity} </span>
          {quantity}
        </span>
      </p>
    </li>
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
          text: `${text.trim()} (${texts.reasons[reason]})`,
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
