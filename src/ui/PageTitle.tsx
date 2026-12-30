import styles from "./PageTitle.module.css";

/** Titre d'un onglet et son slogan. */
export function PageTitle({ title, slogan }: { title: string; slogan: string }) {
  return (
    <div className={styles.title}>
      <h1>{title}</h1>
      <p>{slogan}</p>
    </div>
  );
}
