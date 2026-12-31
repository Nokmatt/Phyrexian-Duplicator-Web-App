import { create } from "zustand";
import { MASSICOT, type PrintSettings, readPrintSettings } from "../domain/sheet.ts";

const KEY = "phyrexian-foundry:print";

function readStored(): PrintSettings {
  try {
    return readPrintSettings(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return MASSICOT;
  }
}

type PrintState = {
  /** Massicot à chaque ouverture : un ancien réglage ne doit pas servir sans être vu. */
  mode: "massicot" | "custom";
  /** Derniers réglages personnalisés, gardés dans le navigateur. */
  custom: PrintSettings;
  setMode: (mode: PrintState["mode"]) => void;
  change: (changes: Partial<PrintSettings>) => void;
  /** Revient au Massicot et oublie les réglages gardés. */
  reset: () => void;
};

export const usePrintStore = create<PrintState>()((set, get) => ({
  mode: "massicot",
  custom: readStored(),
  setMode: (mode) => set({ mode }),
  reset: () => {
    set({ mode: "massicot", custom: MASSICOT });
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Sans accès au navigateur, rien n'y était gardé.
    }
  },
  change: (changes) => {
    const custom = { ...get().custom, ...changes };
    set({ custom });
    try {
      localStorage.setItem(KEY, JSON.stringify(custom));
    } catch {
      // Les réglages valent alors pour cette visite seulement.
    }
  },
}));
