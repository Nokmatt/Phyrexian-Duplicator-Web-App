import { create } from "zustand";
import { findCards } from "../adapters/scryfall.ts";
import type { Card } from "../domain/card.ts";
import { type DeckLine, type DeckProblem, parseDecklist } from "../domain/decklist.ts";

export type DeckEntry = { line: DeckLine; card: Card | null; fallback: boolean };
export type DeckStatus = "idle" | "loading" | "ready" | "error";
type DeckState = {
  /** Texte du champ, gardé quand on change de page. */
  text: string;
  status: DeckStatus;
  entries: DeckEntry[];
  problems: DeckProblem[];
  setText: (text: string) => void;
  prepare: (text: string) => Promise<void>;
};

/** Préparation en cours. Une nouvelle préparation annule la précédente. */
let current: AbortController | null = null;

export const useDeckStore = create<DeckState>((set) => ({
  text: "",
  status: "idle",
  entries: [],
  problems: [],
  setText: (text) => set({ text }),
  prepare: async (text) => {
    current?.abort();
    current = new AbortController();
    const { signal } = current;

    const { entries: lines, problems } = parseDecklist(text);
    set({
      status: "loading",
      problems,
      entries: lines.map((line) => ({ line, card: null, fallback: false })),
    });
    try {
      const { results } = await findCards(
        lines.map((line) => ({ name: line.name, set: line.set, number: line.number })),
        { signal },
      );
      if (signal.aborted) return;
      const entries = lines.map((line, index) => ({
        line,
        card: results[index]?.card ?? null,
        fallback: results[index]?.fallback ?? false,
      }));
      set({ status: "ready", entries });
    } catch {
      if (!signal.aborted) set({ status: "error", entries: [] });
    }
  },
}));
