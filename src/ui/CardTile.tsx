import { useState } from "react";
import { useDeckStore } from "../app/deck-store.ts";
import type { Card } from "../domain/card.ts";
import { decreaseQuantity, increaseQuantity, parseQuantity } from "../domain/quantity.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./DuplicatorPage.module.css";

export function CardTile({ card, line, quantity }: { card: Card; line: number; quantity: number }) {
  const texts = useTexts().duplicator;
  const setQuantity = useDeckStore((state) => state.setQuantity);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const shown = draft ?? String(quantity);

  const commit = (raw: string) => {
    const parsed = parseQuantity(raw);
    if (parsed === null) {
      setInvalid(true);
      setDraft(null);
      return;
    }
    setInvalid(false);
    setDraft(null);
    if (parsed !== quantity) setQuantity(line, parsed);
  };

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
      <div className={styles.controls}>
        <button
          aria-label={texts.decrease(card.name)}
          data-focus-line={line}
          onClick={() => {
            setInvalid(false);
            setDraft(null);
            setQuantity(line, decreaseQuantity(quantity));
          }}
          type="button"
        >
          −
        </button>
        <label className={styles.srOnly} htmlFor={`quantity-${line}`}>
          {texts.quantityLabel(card.name)}
        </label>
        <input
          aria-describedby={invalid ? `quantity-error-${line}` : undefined}
          aria-invalid={invalid}
          id={`quantity-${line}`}
          inputMode="numeric"
          max={500}
          min={0}
          onBlur={(event) => {
            // Après Entrée, la valeur affichée est déjà l'ancienne : ne pas recommencer.
            if (event.target.value !== String(quantity)) commit(event.target.value);
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit(event.currentTarget.value);
            }
          }}
          value={shown}
        />
        <button
          aria-label={texts.increase(card.name)}
          onClick={() => {
            setInvalid(false);
            setDraft(null);
            setQuantity(line, increaseQuantity(quantity));
          }}
          type="button"
        >
          +
        </button>
      </div>
      {invalid && (
        <p className={styles.error} id={`quantity-error-${line}`} role="alert">
          {texts.quantityInvalid}
        </p>
      )}
    </li>
  );
}
