import type { ReactNode } from "react";
import type { CardGroup } from "../domain/card-type.ts";
import { CARD_GROUPS } from "../domain/card-type.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./TypeFilters.module.css";
import { TypeIcon } from "./TypeIcon.tsx";

export type TypeCounts = Partial<Record<CardGroup, number>>;

type Props = {
  counts: TypeCounts;
  active: ReadonlySet<CardGroup>;
  visibleCount: number;
  /** Une partie des cartes est cachée, par un type ou par la recherche. */
  isFiltered: boolean;
  /** Sur la même ligne, après les types. */
  children: ReactNode;
  onToggle: (group: CardGroup) => void;
  onClear: () => void;
};

export function TypeFilters({
  counts,
  active,
  visibleCount,
  isFiltered,
  onToggle,
  onClear,
  children,
}: Props) {
  const labels = useTexts().duplicator.typeFilters;
  const known = CARD_GROUPS.filter((group) => (counts[group] ?? 0) > 0 || active.has(group));
  // « Autres cartes » tout seul ne trie rien : un ancien deck, dont les types sont inconnus.
  const present = known.some((group) => group !== "other") || active.size > 0 ? known : [];
  return (
    <div className={styles.filters}>
      {active.size > 0 && (
        <button
          type="button"
          className={styles.clear}
          aria-label={labels.clear}
          title={labels.clear}
          onClick={onClear}
        >
          <TypeIcon name="clear" />
        </button>
      )}
      {present.map((group) => (
        <button
          key={group}
          type="button"
          aria-pressed={active.has(group)}
          className={styles.button}
          onClick={() => onToggle(group)}
        >
          <TypeIcon name={group} />
          <span>
            {labels.groups[group]} <b>{counts[group] ?? 0}</b>
          </span>
        </button>
      ))}
      <p className={styles.visible} aria-live="polite">
        {isFiltered && labels.visible(visibleCount)}
      </p>
      {children}
    </div>
  );
}
