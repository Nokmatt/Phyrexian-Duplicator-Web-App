import styles from "./PageTitle.module.css";

type Tool = "duplicator" | "decks" | "incubator" | "augur";

/** Titre d'un onglet, précédé du même emblème que dans la navigation, et son slogan. */
export function PageTitle({ tool, title, slogan }: { tool: Tool; title: string; slogan: string }) {
  return (
    <div className={styles.title}>
      <h1>
        <img alt="" height={34} src={`/logos/${tool}.webp`} width={34} />
        {title}
      </h1>
      <p>{slogan}</p>
    </div>
  );
}
