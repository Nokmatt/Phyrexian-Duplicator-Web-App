import { useEffect, useState } from "react";
import { hexToRgb, readHex, rgbToHex } from "../domain/layers.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./IncubatorPage.module.css";

const CHANNELS = ["red", "green", "blue"] as const;

/** La même couleur en palette, en HEX et en RVB. Une saisie en cours ne change rien tant qu'elle est incomplète. */
export function ColorField({
  label,
  color,
  disabled,
  onChange,
  onFinish,
}: {
  label: string;
  color: string;
  disabled?: boolean;
  onChange: (color: string) => void;
  onFinish: () => void;
}) {
  const t = useIncubatorTexts().layers;
  const [hex, setHex] = useState(color);
  useEffect(() => setHex(color), [color]);
  const rgb = hexToRgb(color);
  return (
    <fieldset aria-label={label} className={styles.color}>
      <label>
        <span>{label}</span>
        <input
          disabled={disabled}
          onBlur={onFinish}
          onChange={(event) => onChange(event.target.value)}
          type="color"
          value={color}
        />
      </label>
      <label>
        <span>HEX</span>
        <input
          autoComplete="off"
          disabled={disabled}
          maxLength={7}
          onBlur={() => {
            setHex(color);
            onFinish();
          }}
          onChange={(event) => {
            setHex(event.target.value);
            const read = event.target.value.length >= 6 ? readHex(event.target.value) : null;
            if (read) onChange(read);
          }}
          spellCheck={false}
          value={hex}
        />
      </label>
      {CHANNELS.map((channel, index) => (
        <label key={channel}>
          <span title={t.channels[channel]}>{t.channels[channel].charAt(0)}</span>
          <input
            aria-label={t.channels[channel]}
            disabled={disabled}
            inputMode="numeric"
            onBlur={onFinish}
            onChange={(event) => {
              const value = Math.min(255, Number(event.target.value.replace(/\D/g, "")));
              onChange(rgbToHex(rgb.with(index, value)));
            }}
            value={rgb[index]}
          />
        </label>
      ))}
    </fieldset>
  );
}
