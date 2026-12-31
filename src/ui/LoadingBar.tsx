import styles from "./LoadingBar.module.css";

type Props = {
  label: string;
  /** De 0 à 1. Absent : la durée est inconnue, la barre va et vient. */
  value?: number | undefined;
};

/** La barre de tous les chargements. Sa hauteur est fixe : rien ne saute quand le nombre change. */
export function LoadingBar({ label, value }: Props) {
  return (
    <div className={styles.loading}>
      <progress aria-label={label} max={1} value={value} />
      {value !== undefined && <span aria-hidden="true">{Math.round(value * 100)} %</span>}
    </div>
  );
}
