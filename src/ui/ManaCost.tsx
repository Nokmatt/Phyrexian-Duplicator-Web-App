import { useState } from "react";
import { sitePath } from "../adapters/site-path.ts";
import { parseManaCost } from "../domain/mana.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./ManaCost.module.css";

/** Coût imprimé. Vide : la carte n'en a pas. Absent : inconnu, et l'écran le dit. */
export function ManaCost({ cost }: { cost: string | undefined }) {
  const texts = useTexts().mana;
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const symbols = cost === undefined ? null : parseManaCost(cost);
  if (!symbols) {
    return (
      <span aria-label={texts.unknown} className={styles.unknown} role="img" title={texts.unknown}>
        ?
      </span>
    );
  }
  if (symbols.length === 0) return null;
  const label = texts.cost(symbols.map(({ code }) => code));
  return (
    <span aria-label={label} className={styles.cost} role="img" title={label}>
      {symbols.map(({ code, file }, index) =>
        file && !failed.has(file) ? (
          <img
            alt=""
            height={16}
            key={index}
            onError={() => setFailed((known) => new Set(known).add(file))}
            src={sitePath(`mana/${file}`)}
            width={16}
          />
        ) : (
          <span key={index}>{`{${code}}`}</span>
        ),
      )}
    </span>
  );
}
