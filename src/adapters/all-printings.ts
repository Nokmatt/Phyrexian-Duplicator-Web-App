import type { Card } from "../domain/card.ts";
import type { Printing } from "../domain/printing.ts";
import type { ImageSource } from "../domain/source.ts";
import { GathererError, hasAide, listGathererPrintings } from "./gatherer.ts";
import { listPrintings } from "./printings.ts";
import { listWizardsPrintings } from "./wizards-tokens.ts";

export type GathererPage = { lang: "fr" | "en"; page: number; pages: number };

export type SourceStep = {
  /** Tout ce qui est reçu depuis le début de cette recherche. */
  printings: Printing[];
  /** De 0 à 1. Absent : la source ne donne pas le total. */
  progress?: number | undefined;
  page?: GathererPage | undefined;
};

/** `unknown` : la source n'a pas cette carte. `no-aide` : Gatherer ne se lit pas sans l'aide locale. */
export type SourceOutcome = "done" | "unknown" | "no-aide";
export type SourceResult = { outcome: SourceOutcome; printings: Printing[] };

/** Toutes les éditions d'une carte dans une source. Une panne ou un arrêt lance une erreur. */
export type SourceSearch = (
  card: Card,
  options: { signal: AbortSignal; onStep: (step: SourceStep) => void },
) => Promise<SourceResult>;

const searchScryfall: SourceSearch = async (card, { signal, onStep }) => ({
  outcome: "done",
  printings: await listPrintings(card, {
    signal,
    onPage: (printings, progress) => onStep({ printings, progress }),
  }),
});

const searchGatherer: SourceSearch = async (card, { signal, onStep }) => {
  if (!(await hasAide())) return { outcome: "no-aide", printings: [] };
  signal.throwIfAborted();
  try {
    const printings = await listGathererPrintings(card, {
      signal,
      onPage: (found, page) =>
        onStep({
          printings: found,
          // Le français puis l'anglais : chaque langue vaut la moitié.
          progress: ((page.lang === "fr" ? 0 : 1) + page.page / page.pages) / 2,
          page,
        }),
    });
    return { outcome: printings.length > 0 ? "done" : "unknown", printings };
  } catch (error) {
    if (error instanceof GathererError && error.reason === "unknown")
      return { outcome: "unknown", printings: [] };
    throw error;
  }
};

/** Un catalogue déjà rangé sur le site : tout arrive d'un coup, et seuls des jetons y sont. */
const searchWizards: SourceSearch = async (card) => {
  // Un complément : sans ce catalogue, la carte reste complète chez les deux autres.
  const printings = await listWizardsPrintings(card).catch(() => []);
  return { outcome: printings.length > 0 ? "done" : "unknown", printings };
};

export const searchSource: Record<ImageSource, SourceSearch> = {
  scryfall: searchScryfall,
  gatherer: searchGatherer,
  wizards: searchWizards,
};
