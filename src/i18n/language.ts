import { create } from "zustand";
import type { Texts } from "./fr.ts";

export type Language = "en" | "fr";
const KEY = "phyrexian-foundry:language";

type LanguageState = {
  language: Language;
  texts: Texts | null;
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
  persistLanguage(language);
}

/** Séquence des changements : la réponse la plus récente gagne, jamais une ancienne. */
let changeSequence = 0;

export const useLanguageStore = create<LanguageState>((set) => ({
  language: "en",
  texts: null,
  setLanguage: async (language) => {
    const sequence = ++changeSequence;
    const texts = await loadTexts(language);
    if (sequence !== changeSequence) return;
    set({ language, texts });
    applyLanguage(language);
  },
}));

/** Charge la langue de départ et la met en place avant le premier affichage. */
export async function initializeLanguage(): Promise<Language> {
  const language = initialLanguage();
  const texts = await loadTexts(language);
  useLanguageStore.setState({ language, texts });
  applyLanguage(language);
  return language;
}

/** Textes de la langue affichée, lus pendant le rendu. */
export function useTexts(): Texts {
  const texts = useLanguageStore((state) => state.texts);
  if (!texts) throw new Error("Langue non chargée avant le premier affichage");
  return texts;
}

export function useLanguage(): Language {
  return useLanguageStore((state) => state.language);
}
