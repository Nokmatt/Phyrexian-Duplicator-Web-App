import type { ReactNode } from "react";
import styles from "./SectionHeading.module.css";

/** Titre de section suivi d'un filet, et à droite ce que la section y ajoute. */
export function SectionHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.heading}>
      <h2>{title}</h2>
      <span aria-hidden="true" className={styles.rule} />
      {children}
    </div>
  );
}
