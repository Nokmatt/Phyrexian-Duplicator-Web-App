import { useState } from "react";
import { SWATCHES, type Swatch } from "../domain/layers.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { ColorField } from "./ColorField.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { Toggle } from "./Toggle.tsx";

const ALL = Object.entries(SWATCHES) as [Swatch, string][];

/**
 * Des couleurs à prendre d'un clic. Avec `first`, l'élément a aussi sa couleur d'origine, et `first`
 * est le départ d'une couleur réglée à la main.
 */
export function Swatches({
  color,
  first,
  disabled = false,
  label,
  onChange,
  onFinish,
}: {
  color: string | null;
  first?: string;
  disabled?: boolean;
  /** Ce que ces couleurs peignent. */
  label?: string | undefined;
  onChange: (color: string | null) => void;
  onFinish: () => void;
}) {
  const t = useIncubatorTexts().layers;
  const [isOpen, setIsOpen] = useState(false);
  const isCustom = color !== null && !ALL.some(([, each]) => each === color);
  const choose = (next: string | null) => {
    onChange(next);
    onFinish();
  };
  return (
    <>
      <fieldset className={styles.swatches}>
        <legend>{label ?? t.swatches}</legend>
        {ALL.map(([name, each]) => (
          <button
            aria-label={t.colors[name]}
            aria-pressed={color === each}
            disabled={disabled}
            key={name}
            onClick={() => choose(each)}
            style={{ "--swatch": each } as React.CSSProperties}
            title={t.colors[name]}
            type="button"
          />
        ))}
      </fieldset>
      {first && (
        <div className={styles.actions}>
          <button
            disabled={disabled || color === null}
            onClick={() => {
              setIsOpen(false);
              choose(null);
            }}
            type="button"
          >
            <ActionIcon action="reset" />
            {t.firstColor}
          </button>
          <Toggle
            checked={isOpen || isCustom}
            disabled={disabled || isCustom}
            icon="foil"
            onChange={(next) => {
              setIsOpen(next);
              if (next && color === null) choose(first);
            }}
          >
            {t.ownColor}
          </Toggle>
        </div>
      )}
      {first && color !== null && (isOpen || isCustom) && (
        <ColorField
          color={color}
          disabled={disabled}
          label={label ?? t.partColor}
          onChange={onChange}
          onFinish={onFinish}
        />
      )}
    </>
  );
}
