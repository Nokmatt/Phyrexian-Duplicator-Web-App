import type { ReactNode } from "react";
import { sitePath } from "../adapters/site-path.ts";
import styles from "./PageTitle.module.css";

type Tool = "duplicator" | "decks" | "incubator" | "augur";

type Props = { tool: Tool; title: string; slogan: string; children?: ReactNode };

/** Titre d'un onglet, précédé du même emblème que dans la navigation, son slogan, et à droite ce que la page y ajoute. */
export function PageTitle({ tool, title, slogan, children }: Props) {
  return (
    <div className={styles.title}>
      <h1>
        <img alt="" height={34} src={sitePath(`logos/${tool}.webp`)} width={34} />
        {title}
      </h1>
      <p>{slogan}</p>
      {children}
    </div>
  );
}
