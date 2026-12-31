import type { ReactNode } from "react";
import { ActionIcon } from "./icons.tsx";
import styles from "./Toggle.module.css";

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  icon: Parameters<typeof ActionIcon>[0]["action"];
  children: ReactNode;
  /** Nom complet, quand le texte affiché est raccourci. */
  label?: string | undefined;
  title?: string | undefined;
  disabled?: boolean | undefined;
};

/** Un réglage à activer, en pastille comme les filtres par type. Reste une case à cocher au clavier et à la voix. */
export function Toggle({ checked, onChange, icon, children, label, title, disabled }: Props) {
  return (
    <label className={styles.toggle} title={title}>
      <input
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      <ActionIcon action={icon} />
      {children}
    </label>
  );
}
