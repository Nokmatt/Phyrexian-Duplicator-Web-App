import { useState } from "react";
import { countFilters, type PrintingFilters } from "../domain/printing.ts";
import { type ImageSource, SOURCE_NAMES } from "../domain/source.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./PrintingFilters.module.css";

/** Sur un petit écran, les filtres laissent d'abord la place aux visuels. */
const ROOMY = "(min-width: 41.3125rem) and (min-height: 37.5rem)";

export function PrintingFiltersPanel({
  filters,
  sources,
  name,
  onFilters,
}: {
  filters: PrintingFilters;
  /** Celles qui ont donné au moins un visuel. */
  sources: ImageSource[];
  name: string;
  onFilters: (filters: PrintingFilters) => void;
}) {
  const { filters: texts, langNames } = useTexts().duplicator.gallery;
  const [openAtFirst] = useState(() => window.matchMedia(ROOMY).matches);
  return (
    <details className={styles.filters} open={openAtFirst}>
      <summary>{texts.title(countFilters(filters))}</summary>
      <div>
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
        <label>
          {texts.set}
          <input
            autoComplete="off"
            onChange={(event) => onFilters({ ...filters, set: event.target.value })}
            type="search"
            value={filters.set}
          />
        </label>
        {(["fullArt", "foil", "highRes"] as const).map((trait) => (
          <label key={trait}>
            <input
              checked={filters[trait]}
              onChange={(event) => onFilters({ ...filters, [trait]: event.target.checked })}
              type="checkbox"
            />
            {texts[trait]}
          </label>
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
