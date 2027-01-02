import { PRINT_LIMITS, type PrintProblem } from "../domain/sheet.ts";
import { useLanguageStore, useTexts } from "../i18n/language.ts";
import styles from "./PrintOptions.module.css";

export const PROBLEM_ID = "print-problems";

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
