import { Fragment, useState } from "react";
import { useDeckStore } from "../app/deck-store.ts";
import type { Card } from "../domain/card.ts";
import { faceOrigin, type OnlyFace, printedFaces } from "../domain/faces.ts";
import { decreaseQuantity, increaseQuantity, parseQuantity } from "../domain/quantity.ts";
import { imageSource, SOURCE_NAMES } from "../domain/source.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./DuplicatorPage.module.css";
import { ImageQuality } from "./ImageQuality.tsx";
import { ManaCost } from "./ManaCost.tsx";

type Props = {
  card: Card;
  line: number;
  quantity: number;
  /** Nombre de visuels différents parmi les exemplaires. */
  visuals: number;
  /** Un des exemplaires a une image peu nette. */
  isBlurry: boolean;
  /** Seule face à imprimer. */
  onlyFace: OnlyFace | undefined;
  onZoom: () => void;
};

export function CardTile({ card, line, quantity, visuals, isBlurry, onlyFace, onZoom }: Props) {
  const texts = useTexts().duplicator;
  const setQuantity = useDeckStore((state) => state.setQuantity);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const printed = printedFaces(card, onlyFace);
  // Deux faces du même tirage n'en écrivent qu'un.
  const shownOrigins = card.back ? printed : printed.slice(0, 1);
  const origins = shownOrigins.map(({ index }) => faceOrigin(card, index));
  const sources = [
    ...new Set(shownOrigins.map(({ index }) => SOURCE_NAMES[imageSource(card, index)])),
  ];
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
    <li className={styles.tile} data-faces={printed.length}>
      {printed.map(({ face }) => (
        <Fragment key={face.previewUrl}>
          <div className={styles.band}>
            {(face.parts ?? [{ name: face.name }]).map((part) => (
              <p key={part.name}>
                <ManaCost cost={part.manaCost} />
                {part.name}
              </p>
            ))}
          </div>
          <div className={styles.art}>
            <img alt={face.name} height={680} loading="lazy" src={face.previewUrl} width={488} />
            <button
              aria-haspopup="dialog"
              aria-label={texts.enlarge(face.name)}
              onClick={onZoom}
              type="button"
            />
          </div>
        </Fragment>
      ))}
      <div className={styles.details}>
        {invalid ? (
          <p className={styles.quantityError} id={`quantity-error-${line}`} role="alert">
            {texts.quantityInvalid}
          </p>
        ) : (
          <>
            <p className={styles.origin}>
              <span className={styles.edition}>
                {origins
                  .map(
                    ({ set, number, lang }) =>
                      `${set.toUpperCase()} ${number} · ${lang.toUpperCase()}`,
                  )
                  .join(" / ")}
                {visuals > 1 && ` · ${texts.visuals(visuals)}`}
              </span>
              {isBlurry && (
                <span className={styles.blurry} title={texts.blurry.hint}>
                  <span aria-hidden="true">{texts.blurry.mark}</span>
                  <span className={styles.srOnly}>{texts.gallery.lowRes}</span>
                </span>
              )}
              <span>{sources.join(" / ")}</span>
            </p>
            <ImageQuality faces={printed.map(({ face }) => face)} />
          </>
        )}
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
        {onlyFace !== undefined && printed.length < card.faces.length && (
          <p className={styles.origin}>{texts.gallery.faces.only(onlyFace + 1)}</p>
        )}
      </div>
    </li>
  );
}
