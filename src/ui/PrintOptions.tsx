import { useState } from "react";
import { usePrintStore } from "../app/print-store.ts";
import {
  HISTORIQUE,
  MASSICOT,
  type MarkStyle,
  PRINT_LIMITS,
  type PrintField,
  type PrintPage,
  type PrintProblem,
} from "../domain/sheet.ts";
import { useLanguageStore, useTexts } from "../i18n/language.ts";
import { CardBack } from "./CardBack.tsx";
import styles from "./PrintOptions.module.css";
import { SheetPreview } from "./SheetPreview.tsx";
import toggleStyles from "./Toggle.module.css";
import { Toggle } from "./Toggle.tsx";

const MARK_STYLES: MarkStyle[] = ["long", "short", "none"];
const PROBLEM_ID = "print-problems";

/** Accepte la virgule et le point. Un texte vide ou illisible n'est pas un nombre. */
const readMm = (text: string) =>
  /^\s*-?\d+(?:[.,]\d+)?\s*$/.test(text) ? Number(text.replace(",", ".")) : Number.NaN;

/** Curseur et champ d'une même valeur. Le champ accepte aussi une valeur hors du pas. */
function MmField({ field, invalid }: { field: PrintField; invalid: boolean }) {
  const label = useTexts().print.fields[field];
  const language = useLanguageStore((state) => state.language);
  const value = usePrintStore((state) => state.custom[field]);
  const change = usePrintStore((state) => state.change);
  const [draft, setDraft] = useState<string | null>(null);
  const { min, max, step } = PRINT_LIMITS[field];
  const shown = Number.isNaN(value)
    ? ""
    : value.toLocaleString(language, { maximumFractionDigits: 3, useGrouping: false });
  return (
    <div className={styles.field}>
      <label htmlFor={field}>{label}</label>
      <input
        aria-hidden="true"
        max={max}
        min={min}
        onChange={(event) => {
          setDraft(null);
          change({ [field]: Number(event.target.value) });
        }}
        step={step}
        tabIndex={-1}
        type="range"
        value={Number.isNaN(value) ? min : value}
      />
      <span className={styles.value}>
        <input
          aria-describedby={invalid ? PROBLEM_ID : undefined}
          aria-invalid={invalid}
          id={field}
          inputMode="decimal"
          onBlur={() => {
            if (!Number.isNaN(value)) setDraft(null);
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            change({ [field]: readMm(event.target.value) });
          }}
          onKeyDown={(event) => {
            const direction = { ArrowUp: 1, ArrowDown: -1 }[event.key];
            if (!direction) return;
            event.preventDefault();
            setDraft(null);
            const next = (Number.isNaN(value) ? min : value) + direction * step;
            change({ [field]: Math.min(max, Math.max(min, Number(next.toFixed(3)))) });
          }}
          value={draft ?? shown}
        />
        mm
      </span>
    </div>
  );
}

/** Annoncé dès qu'un réglage ne peut pas s'imprimer. */
export function PrintProblems({ problems }: { problems: PrintProblem[] }) {
  const texts = useTexts().print;
  const language = useLanguageStore((state) => state.language);
  const explain = (problem: PrintProblem) => {
    if (problem.code !== "range") return texts.problems[problem.code];
    const { min, max } = PRINT_LIMITS[problem.field];
    return texts.range(
      texts.fields[problem.field],
      min.toLocaleString(language),
      max.toLocaleString(language),
    );
  };

  return (
    <div aria-live="polite" className={styles.problems} id={PROBLEM_ID}>
      {problems.map((problem) => (
        <p key={problem.code === "range" ? problem.field : problem.code}>{explain(problem)}</p>
      ))}
    </div>
  );
}

type Props = { disabled: boolean; pages: PrintPage[]; problems: PrintProblem[] };

export function PrintOptions({ disabled, pages, problems }: Props) {
  const texts = useTexts().print;
  const { custom, change } = usePrintStore();
  const wrong = new Set(problems.map((problem) => (problem.code === "range" ? problem.field : "")));
  const fields = (...names: PrintField[]) =>
    names.map((field) => <MmField field={field} invalid={wrong.has(field)} key={field} />);

  return (
    <div className={styles.options} id="print-options">
      <fieldset className={styles.settings} disabled={disabled}>
        <div className={styles.groups}>
          <fieldset>
            <legend>{texts.spacing}</legend>
            {fields("gapMm")}
          </fieldset>
          <fieldset>
            <legend>{texts.marks}</legend>
            <div className={styles.choices}>
              {MARK_STYLES.map((style) => (
                <label className={toggleStyles.toggle} key={style}>
                  <input
                    checked={custom.marks === style}
                    name="mark-style"
                    onChange={() => change({ marks: style })}
                    type="radio"
                  />
                  {texts.markStyles[style]}
                </label>
              ))}
            </div>
            {custom.marks === "long" && fields("thicknessMm", "fromCardMm", "fromPageMm")}
          </fieldset>
          <fieldset>
            <legend>{texts.position}</legend>
            {fields("offsetXMm", "offsetYMm")}
          </fieldset>
          <fieldset>
            <legend>{texts.options}</legend>
            <Toggle
              checked={custom.duplex}
              icon="duplex"
              onChange={(checked) => change({ duplex: checked })}
            >
              {texts.duplex}
            </Toggle>
            {custom.duplex && (
              <>
                <p className={styles.hint}>{texts.duplexHint}</p>
                <CardBack />
                {fields("backOffsetXMm", "backOffsetYMm")}
              </>
            )}
            <Toggle
              checked={custom.ruler}
              icon="ruler"
              label={texts.ruler}
              title={texts.ruler}
              onChange={(checked) => change({ ruler: checked })}
            >
              {texts.rulerShort}
            </Toggle>
            <Toggle
              checked={custom.light}
              icon="light"
              onChange={(checked) => change({ light: checked })}
              title={texts.lightHint}
            >
              {texts.light}
            </Toggle>
          </fieldset>
        </div>
        <p className={styles.hint}>{texts.fixed}</p>
        <div className={styles.resets}>
          <button onClick={() => change(MASSICOT)} type="button">
            {texts.resetMassicot}
          </button>
          <button onClick={() => change(HISTORIQUE)} type="button">
            {texts.resetDesktop}
          </button>
        </div>
      </fieldset>
      {pages.length > 0 && <SheetPreview pages={pages} />}
    </div>
  );
}
