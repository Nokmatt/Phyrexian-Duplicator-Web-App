import type { Card } from "../domain/card.ts";
import { type Printing, sortPrintings } from "../domain/printing.ts";
import { GathererError, hasAide, listGathererPrintings } from "./gatherer.ts";
import { listPrintings } from "./printings.ts";

export type GathererStep = { lang: "fr" | "en"; page: number; pages: number };

/** Une page reçue, d'une source : la liste cumulée, et l'étape de Gatherer si elle existe. */
export type AllPrintingsStep = {
  source: "scryfall" | "gatherer";
  printings: Printing[];
  progress?: number;
  gatherer?: GathererStep;
};

export type AllPrintingsOptions = {
  signal?: AbortSignal;
  /** Recherche Gatherer seule, sur une liste Scryfall déjà reçue (« Réessayer » ne relance que Gatherer). */
  only?: "gatherer";
  basePrintings?: Printing[];
  onStep?: (step: AllPrintingsStep) => void;
};

/** `down` : panne de Gatherer, visuels déjà reçus gardés. `unknown` : carte absente de Gatherer. */
export type GathererOutcome = "ok" | "down" | "unknown" | "no-aide";

export type AllPrintingsResult = {
  printings: Printing[];
  scryfallFailed: boolean;
  gatherer: GathererOutcome;
};

/**
 * Scryfall en entier, puis Gatherer en entier, sans React.
 * Dans la liste, la langue passe avant la source : tout le français d'abord, puis tout l'anglais.
 * Une panne d'une source n'empêche pas l'autre ; le résultat final les distingue.
 * L'abandon (fenêtre fermée) relance l'erreur d'abandon, sans résultat partiel.
 */
export async function listAllPrintings(
  card: Card,
  options: AllPrintingsOptions = {},
): Promise<AllPrintingsResult> {
  const { signal } = options;
  const aide = hasAide();
  // Avec les deux sources, chacune vaut la moitié de la barre : elle ne recule jamais.
  let both = false;
  void aide.then((present) => {
    both = present;
  });
  // Une panne au milieu a pu laisser des éditions de Gatherer : elles sont relues, donc pas gardées deux fois.
  let collected: Printing[] =
    options.only === "gatherer"
      ? (options.basePrintings ?? []).filter(({ source }) => source !== "gatherer")
      : [];
  let scryfallFailed = false;

  if (options.only !== "gatherer") {
    try {
      const scryfall = await listPrintings(card, {
        ...(signal ? { signal } : {}),
        onPage: (printings, progress) => {
          collected = sortPrintings(printings);
          options.onStep?.({
            source: "scryfall",
            printings: collected,
            ...(progress !== undefined ? { progress: both ? progress / 2 : progress } : {}),
          });
        },
      });
      collected = sortPrintings(scryfall);
    } catch (error) {
      if (signal?.aborted) throw error;
      scryfallFailed = true;
    }
  }

  const present = await aide;
  // Sans cela, une fenêtre fermée ici laisserait croire à une liste complète.
  signal?.throwIfAborted();
  if (present) {
    const base = collected;
    try {
      const gatherer = await listGathererPrintings(card, {
        ...(signal ? { signal } : {}),
        onPage: (found, info) => {
          collected = sortPrintings([...base, ...found]);
          const read = ((info.lang === "fr" ? 0 : 1) + info.page / info.pages) / 2;
          options.onStep?.({
            source: "gatherer",
            printings: collected,
            progress: options.only === "gatherer" ? read : 0.5 + read / 2,
            gatherer: info,
          });
        },
      });
      return {
        printings: sortPrintings([...base, ...gatherer]),
        scryfallFailed,
        gatherer: gatherer.length > 0 ? "ok" : "unknown",
      };
    } catch (error) {
      if (error instanceof GathererError) {
        return { printings: collected, scryfallFailed, gatherer: error.reason };
      }
      if (signal?.aborted) throw error;
      return { printings: collected, scryfallFailed, gatherer: "down" };
    }
  }

  return { printings: collected, scryfallFailed, gatherer: "no-aide" };
}
