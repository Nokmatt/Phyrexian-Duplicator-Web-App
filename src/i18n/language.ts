import { create } from "zustand";
import type { Texts } from "./fr.ts";

export type Language = "en" | "fr";
const KEY = "phyrexian-foundry:language";

type LanguageState = {
  language: Language;
  texts: Texts | null;
  loadError: boolean;
  setLanguage: (language: Language) => Promise<void>;
};

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "fr";
}

/** Langue enregistrée, ou null si le stockage est absent, refusé ou illisible. */
export function readStoredLanguage(): Language | null {
  try {
    const stored = localStorage.getItem(KEY);
    return isLanguage(stored) ? stored : null;
  } catch {
    return null;
  }
}

function persistLanguage(language: Language): void {
  try {
    localStorage.setItem(KEY, language);
  } catch {
    // Le choix vaut alors pour cette visite seulement.
  }
}

/** Langue de départ : le choix gardé, sinon le navigateur si français ou anglais, sinon l'anglais. */
export function initialLanguage(): Language {
  const stored = readStoredLanguage();
  if (stored) return stored;
  try {
    return navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en";
  } catch {
    return "en";
  }
}

export async function loadTexts(language: Language): Promise<Texts> {
  return language === "fr" ? (await import("./fr.ts")).fr : (await import("./en.ts")).en;
}

function applyLanguage(language: Language): void {
  try {
    document.documentElement.lang = language;
  } catch {
    // Hors navigateur, il n'y a pas de page à annoter.
  }
}

/** Séquence des changements : la réponse la plus récente gagne, jamais une ancienne. */
let changeSequence = 0;

export const useLanguageStore = create<LanguageState>((set) => ({
  language: "en",
  texts: null,
  loadError: false,
  setLanguage: async (language) => {
    const sequence = ++changeSequence;
    let texts: Texts;
    try {
      texts = await loadTexts(language);
    } catch {
      if (sequence === changeSequence) set({ loadError: true });
      return;
    }
    if (sequence !== changeSequence) return;
    set({ language, texts, loadError: false });
    applyLanguage(language);
    // Seul un clic explicite enregistre un choix ; l'initialisation ne persiste pas.
    persistLanguage(language);
  },
}));

/**
 * Charge la langue de départ. Si son fichier échoue, l'autre langue est essayée.
 * Renvoie null si les deux fichiers échouent : l'appelant affiche alors une phrase bilingue.
 */
export async function initializeLanguage(): Promise<Language | null> {
  const first = initialLanguage();
  const second: Language = first === "fr" ? "en" : "fr";
  for (const language of [first, second]) {
    try {
      const texts = await loadTexts(language);
      useLanguageStore.setState({ language, texts, loadError: false });
      applyLanguage(language);
      return language;
    } catch {
      // L'autre langue est essayée, ou le repli bilingue prend le relais.
    }
  }
  return null;
}

/** Textes de la langue affichée, lus pendant le rendu. */
export function useTexts(): Texts {
  const texts = useLanguageStore((state) => state.texts);
  if (!texts) throw new Error("Langue non chargée avant le premier affichage");
  return texts;
}
