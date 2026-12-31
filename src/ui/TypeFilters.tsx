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
  onToggle: (group: CardGroup) => void;
  onClear: () => void;
};

export function TypeFilters({ counts, active, visibleCount, onToggle, onClear }: Props) {
  const labels = useTexts().duplicator.typeFilters;
  const present = CARD_GROUPS.filter((group) => (counts[group] ?? 0) > 0 || active.has(group));
  // « Autres cartes » tout seul ne trie rien : un ancien deck, dont les types sont inconnus.
  if (present.every((group) => group === "other") && active.size === 0) return null;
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
        {active.size > 0 && labels.visible(visibleCount)}
      </p>
    </div>
  );
}
