import type { Card } from "../domain/card.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./CopyPicker.module.css";
import { ImageQuality } from "./ImageQuality.tsx";

type Props = {
  /** Le visuel de chaque exemplaire, dans l'ordre. */
  cards: Card[];
  /** Exemplaire visé, à partir de 0 ; `null` pour tous. */
  copy: number | null;
  onCopy: (copy: number | null) => void;
  /** Positions des exemplaires flous. */
  blurry: number[];
  /** Ne montrer que les flous. L'exemplaire visé reste là, même devenu net. */
  onlyBlurry: boolean;
  onOnlyBlurry: (only: boolean) => void;
};

/** Une vignette par exemplaire, avec son numéro et sa netteté. Un clic choisit celui à changer. */
export function CopyPicker({ cards, copy, onCopy, blurry, onlyBlurry, onOnlyBlurry }: Props) {
  const texts = useTexts().duplicator.gallery.copies;
  return (
    <fieldset className={styles.picker}>
      <legend className={styles.legend}>{texts.legend}</legend>
      {!onlyBlurry && (
        <label className={styles.all} title={texts.all}>
          <input
            aria-label={texts.all}
            checked={copy === null}
            name="copy"
            onChange={() => onCopy(null)}
            type="radio"
          />
          {texts.allShort}
        </label>
      )}
      {blurry.length > 0 && (
        <button
          aria-pressed={onlyBlurry}
          className={styles.blurry}
          onClick={() => onOnlyBlurry(!onlyBlurry)}
          title={onlyBlurry ? texts.showAll : texts.onlyBlurry}
          type="button"
        >
          {texts.blurry(blurry.length)}
        </button>
      )}
      {cards.map(
        (card, index) =>
          (!onlyBlurry || index === copy || blurry.includes(index)) && (
            <label className={styles.copy} key={index}>
              <span className={styles.visual}>
                <img
                  alt=""
                  height={680}
                  loading="lazy"
                  src={card.faces[0]?.previewUrl}
                  width={488}
                />
                <span className={styles.number}>{index + 1}</span>
              </span>
              <ImageQuality faces={card.faces} id={`copy-quality-${index}`} pillOnly />
              <input
                aria-describedby={`copy-quality-${index}`}
                aria-label={texts.one(index + 1)}
                checked={copy === index}
                name="copy"
                onChange={() => onCopy(index)}
                type="radio"
              />
            </label>
          ),
      )}
    </fieldset>
  );
}
