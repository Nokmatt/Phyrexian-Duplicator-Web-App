import type { Ref } from "react";
import { useTexts } from "../i18n/language.ts";
import styles from "./CopyPicker.module.css";

/** Au-delà, une rangée de boutons prendrait la place des vignettes. */
const MAX_BUTTONS = 12;

type Props = {
  quantity: number;
  /** Exemplaire visé, à partir de 0 ; `null` pour tous. */
  copy: number | null;
  onCopy: (copy: number | null) => void;
  ref: Ref<HTMLFieldSetElement>;
};

/** Où appliquer le visuel : à tous les exemplaires de la carte, ou à un seul. */
export function CopyPicker({ quantity, copy, onCopy, ref }: Props) {
  const texts = useTexts().duplicator.gallery.copies;
  const copies = Array.from({ length: quantity }, (_, index) => index);
  return (
    <fieldset className={styles.picker} ref={ref}>
      <legend>{texts.legend}</legend>
      {quantity > MAX_BUTTONS ? (
        <select
          aria-label={texts.legend}
          onChange={(event) =>
            onCopy(event.target.value === "" ? null : Number(event.target.value))
          }
          value={copy ?? ""}
        >
          <option value="">{texts.all}</option>
          {copies.map((index) => (
            <option key={index} value={index}>
              {texts.one(index + 1)}
            </option>
          ))}
        </select>
      ) : (
        [null, ...copies].map((value) => (
          <label key={value ?? "all"}>
            <input
              aria-label={value === null ? texts.all : texts.one(value + 1)}
              checked={value === copy}
              name="copy"
              onChange={() => onCopy(value)}
              type="radio"
            />
            {value === null ? texts.allShort : value + 1}
          </label>
        ))
      )}
    </fieldset>
  );
}
