import { useState } from "react";
import { useLanguageStore } from "../i18n/language.ts";
import styles from "./IncubatorPage.module.css";

type Bounds = [number, number];

type Props = {
  label: string;
  value: number;
  /** Du plus petit au plus grand, puis le pas. */
  range: [number, number, number];
  /** La valeur, telle qu'on la lit. */
  shown: string;
  onChange: (value: number) => void;
  /** Le glissement est fini : il compte pour une action. */
  onFinish: () => void;
  disabled?: boolean;
  /**
   * Ce que vaut 1 dans l'unité lue : 100 pour un zoom de 1 montré « 100 % ». Avec lui, la valeur
   * s'écrit aussi à la main.
   */
  scale?: number;
  /** Ce qu'on peut écrire à la main. Par défaut, pas plus que le curseur. */
  limits?: Bounds;
};

/** Accepte la virgule, le point et l'unité recopiée. */
export function readTyped(text: string): number | null {
  const match = /^\s*([-−]?)(\d*(?:[.,]\d*)?)\s*(?:[%°]|px)?\s*$/.exec(text);
  const digits = match?.[2]?.replace(",", ".") ?? "";
  if (!/\d/.test(digits)) return null;
  return Number(digits) * (match?.[1] ? -1 : 1);
}

const clamp = (value: number, [min, max]: Bounds) => Math.min(max, Math.max(min, value));
/** Sans les restes de calcul : 0,3 et pas 0,30000000000000004. */
const tidy = (value: number) => Number(value.toFixed(6));

function TypedValue({
  label,
  value,
  step,
  scale,
  limits,
  unit,
  onChange,
  onFinish,
  disabled,
}: Pick<Props, "label" | "value" | "onChange" | "onFinish" | "disabled"> & {
  step: number;
  scale: number;
  limits: Bounds;
  unit: string;
}) {
  const language = useLanguageStore((state) => state.language);
  /** Le texte en cours de saisie ; `null` : la valeur elle-même. */
  const [draft, setDraft] = useState<string | null>(null);
  const shown = (value * scale).toLocaleString(language, {
    maximumFractionDigits: 1,
    useGrouping: false,
  });
  const apply = (next: number) => onChange(tidy(clamp(next, limits)));
  const finish = () => {
    const typed = draft === null ? null : readTyped(draft);
    if (typed !== null) apply(typed / scale);
    setDraft(null);
    onFinish();
  };
  return (
    <span className={styles.typed}>
      <input
        aria-label={`${label} ${unit}`.trim()}
        disabled={disabled}
        inputMode="decimal"
        onBlur={finish}
        onChange={(event) => {
          setDraft(event.target.value);
          const typed = readTyped(event.target.value);
          // « 15 » passe par « 1 » : hors limites, la carte attend la fin de la saisie.
          if (typed !== null && clamp(typed / scale, limits) === typed / scale)
            onChange(tidy(typed / scale));
        }}
        onFocus={(event) => event.target.select()}
        onKeyDown={(event) => {
          const direction = { ArrowUp: 1, ArrowDown: -1 }[event.key];
          if (event.key === "Enter") finish();
          if (!direction && event.key !== "Enter") return;
          // Entrée valide la valeur, pas toute la carte.
          event.preventDefault();
          if (!direction) return;
          setDraft(null);
          apply(value + direction * step);
        }}
        value={draft ?? shown}
      />
      {unit}
    </span>
  );
}

export function Range({
  label,
  value,
  range: [min, max, step],
  shown,
  onChange,
  onFinish,
  disabled,
  scale,
  limits = [min, max],
}: Props) {
  return (
    <div className={styles.range}>
      <span aria-hidden="true">{label}</span>
      <input
        aria-label={label}
        aria-valuetext={shown}
        disabled={disabled}
        max={max}
        min={min}
        onBlur={onFinish}
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerUp={onFinish}
        step={step}
        type="range"
        value={value}
      />
      {scale === undefined ? (
        <span className={styles.value}>{shown}</span>
      ) : (
        <TypedValue
          disabled={disabled ?? false}
          label={label}
          limits={limits}
          onChange={onChange}
          onFinish={onFinish}
          scale={scale}
          step={step}
          unit={shown.replace(/^[-−\d.,\s]+/, "")}
          value={value}
        />
      )}
    </div>
  );
}
