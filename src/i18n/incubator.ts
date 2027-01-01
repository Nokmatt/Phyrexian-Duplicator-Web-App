import { incubatorEn } from "./incubator.en.ts";
import { incubatorFr } from "./incubator.fr.ts";
import { useLanguageStore } from "./language.ts";

/** Les textes d'Incubator voyagent avec sa page : les autres outils s'ouvrent sans les charger. */
export const useIncubatorTexts = () =>
  useLanguageStore((state) => state.language) === "fr" ? incubatorFr : incubatorEn;
