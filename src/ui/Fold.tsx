import { type ReactNode, useState } from "react";
import styles from "./IncubatorPage.module.css";

const KEY = "phyrexian-foundry-unfolded";
/** Les groupes dépliés ou repliés à la main, le temps de la visite. */
const readChoices = (): Record<string, boolean> => {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    return Object.fromEntries(
      Object.entries(kept ?? {}).filter(([, isOpen]) => typeof isOpen === "boolean"),
    );
  } catch {
    return {};
  }
};

/** Un groupe de réglages à déplier. Il reste comme la personne l'a laissé, d'une carte à l'autre. */
export function Fold({
  id,
  title,
  openAtFirst = false,
  children,
}: {
  id: string;
  title: string;
  openAtFirst?: boolean;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(() => readChoices()[id] ?? openAtFirst);
  return (
    <details
      className={styles.more}
      onToggle={({ currentTarget: { open } }) => {
        if (open === isOpen) return;
        setOpen(open);
        try {
          sessionStorage.setItem(KEY, JSON.stringify({ ...readChoices(), [id]: open }));
        } catch {
          // Un navigateur sans mémoire : le groupe s'ouvre quand même.
        }
      }}
      open={isOpen}
    >
      <summary>{title}</summary>
      {isOpen && <div>{children}</div>}
    </details>
  );
}
