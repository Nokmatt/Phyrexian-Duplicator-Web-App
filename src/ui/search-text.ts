import type { CardSearch } from "../app/printings-queue.ts";
import { type ImageSource, SOURCE_NAMES } from "../domain/source.ts";
import type { Texts } from "../i18n/fr.ts";

/** « Gatherer · français · page 1 sur 2 · Sol Ring » : la dernière étape de cette carte. */
export function describeSearch({ card, last, ...halves }: CardSearch, texts: Texts["duplicator"]) {
  // Une source finie n'a plus rien à dire : l'autre, encore en lecture, prend la parole.
  const isRunning = (source: ImageSource) => halves[source].status === "running";
  const source = isRunning(last)
    ? last
    : ((["gatherer", "scryfall"] as const).find(isRunning) ?? last);
  const page = halves[source].page;
  return [
    SOURCE_NAMES[source],
    ...(page
      ? [texts.gallery.langNames[page.lang], texts.searchSteps.page(page.page, page.pages)]
      : []),
    card.name,
  ].join(" · ");
}

/** L'avancement d'une carte. Sans l'aide, Scryfall compte seul. Absent : total inconnu. */
export function searchValue({ scryfall, gatherer }: CardSearch): number | undefined {
  const part = ({ status, progress }: typeof scryfall) =>
    status === "running" || status === "pending" ? (progress ?? 0) : 1;
  if (scryfall.status === "running" && scryfall.progress === undefined) return undefined;
  if (gatherer.status === "no-aide") return part(scryfall);
  return (part(scryfall) + part(gatherer)) / 2;
}
