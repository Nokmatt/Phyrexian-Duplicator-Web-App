import { useEffect, useState } from "react";
import styles from "./LoadingBar.module.css";

type Props = {
  label: string;
  /** Ce qui se passe en ce moment, écrit au-dessus de la barre. */
  detail?: string | undefined;
  /** De 0 à 1. Absent : la durée est inconnue, la barre va et vient. */
  value?: number | undefined;
  /** Début du travail, selon `performance.now()`. Absent : le premier affichage de la barre. */
  since?: number | undefined;
};

/** « 8 s », puis « 1 min 05 s » : la même écriture en français et en anglais. */
const formatElapsed = (seconds: number) =>
  seconds < 60
    ? `${seconds} s`
    : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;

/** Le temps passé depuis le début. Calculé sur l'horloge : un onglet en veille ne le fausse pas. */
function useElapsedSeconds(since: number | undefined): number {
  const [start] = useState(() => performance.now());
  const from = since ?? start;
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.floor((now - from) / 1000));
}

/** La barre de tous les chargements. Sa hauteur est fixe : rien ne saute quand le nombre change. */
export function LoadingBar({ label, detail, value, since }: Props) {
  const seconds = useElapsedSeconds(since);
  return (
    <div className={styles.loading}>
      {detail !== undefined && <p title={detail}>{detail}</p>}
      <progress aria-label={label} max={1} value={value} />
      {/* Caché aux lecteurs d'écran : la barre donne déjà l'avancement, et chaque seconde lasserait. */}
      <span aria-hidden="true">
        {value !== undefined && `${Math.round(value * 100)} % · `}
        {formatElapsed(seconds)}
      </span>
    </div>
  );
}
