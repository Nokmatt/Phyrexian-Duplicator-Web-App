import { useMemo, useState } from "react";
import { listSets } from "../domain/card-set.ts";
import { countFilters, type Printing, type PrintingFilters } from "../domain/printing.ts";
import { type ImageSource, SOURCE_NAMES } from "../domain/source.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./PrintingFilters.module.css";
import { SetPicker } from "./SetPicker.tsx";
import { Toggle } from "./Toggle.tsx";

/** Sur un petit écran, les filtres laissent d'abord la place aux visuels. */
const ROOMY = "(min-width: 41.3125rem) and (min-height: 37.5rem)";

export function PrintingFiltersPanel({
  filters,
  printings,
  name,
  onFilters,
}: {
  filters: PrintingFilters;
  /** Tous les visuels reçus, avant les filtres. */
  printings: Printing[];
  name: string;
  onFilters: (filters: PrintingFilters) => void;
}) {
  const { filters: texts, langNames } = useTexts().duplicator.gallery;
  const [openAtFirst] = useState(() => window.matchMedia(ROOMY).matches);
  const sources = [...new Set(printings.map(({ source }) => source))];
  const sets = useMemo(() => listSets(printings), [printings]);
  return (
    <details className={styles.filters} open={openAtFirst}>
      <summary>{texts.title(countFilters(filters))}</summary>
      {/* D'abord ce qu'on cherche, puis les qualités du visuel. */}
      <div className={styles.row}>
        <label>
          {texts.lang}
          <select
            onChange={(event) =>
              onFilters({ ...filters, lang: event.target.value as PrintingFilters["lang"] })
            }
            value={filters.lang}
          >
            <option value="all">{texts.all}</option>
            <option value="fr">{langNames.fr}</option>
            <option value="en">{langNames.en}</option>
          </select>
        </label>
        {/* Sans l'aide, une seule source : ce choix n'aurait pas de sens. */}
        {(sources.length > 1 || filters.source !== "all") && (
          <label>
            {texts.source}
            <select
              onChange={(event) =>
                onFilters({ ...filters, source: event.target.value as PrintingFilters["source"] })
              }
              value={filters.source}
            >
              <option value="all">{texts.all}</option>
              {Object.entries(SOURCE_NAMES).map(
                ([source, sourceName]) =>
                  (sources.includes(source as ImageSource) || source === filters.source) && (
                    <option key={source} value={source}>
                      {sourceName}
                    </option>
                  ),
              )}
            </select>
          </label>
        )}
        <SetPicker
          onChoose={(set) => onFilters({ ...filters, set })}
          sets={sets}
          value={filters.set}
        />
      </div>
      <div className={styles.row}>
        {(["fullArt", "foil", "highRes"] as const).map((trait) => (
          <Toggle
            checked={filters[trait]}
            icon={trait}
            key={trait}
            onChange={(checked) => onFilters({ ...filters, [trait]: checked })}
          >
            {texts[trait]}
          </Toggle>
        ))}
        <a
          href={`https://scryfall.com/search?q=${encodeURIComponent(`"${name}"`)}`}
          rel="noreferrer"
          target="_blank"
        >
          {texts.searchScryfall}
        </a>
      </div>
    </details>
  );
}
