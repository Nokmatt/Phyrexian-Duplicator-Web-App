import styles from "./IncubatorPage.module.css";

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
};

export function Range({
  label,
  value,
  range: [min, max, step],
  shown,
  onChange,
  onFinish,
  disabled,
}: Props) {
  return (
    <label className={styles.range}>
      <span>{label}</span>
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
      <span className={styles.value}>{shown}</span>
    </label>
  );
}
