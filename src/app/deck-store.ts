import { create } from "zustand";
import { findCards } from "../adapters/scryfall.ts";
import type { Card } from "../domain/card.ts";
import { type DeckLine, type DeckProblem, parseDecklist } from "../domain/decklist.ts";
import { restoreQuantity as restoreQuantityValue } from "../domain/quantity.ts";

export type DeckEntry = {
  line: DeckLine;
  card: Card | null;
  fallback: boolean;
  /** Dernière quantité non nulle, pour réintégrer une carte à 0. */
  lastNonZero?: number;
};
export type DeckStatus = "idle" | "loading" | "ready" | "error";
type DeckState = {
  /** Texte du champ, gardé quand on change de page. */
  text: string;
  status: DeckStatus;
  entries: DeckEntry[];
  problems: DeckProblem[];
  /** Ligne dont le bouton doit recevoir le focus après un passage à 0 ou une réintégration. */
  pendingFocusLine: number | null;
  setText: (text: string) => void;
  prepare: (text: string) => Promise<void>;
  setQuantity: (line: number, quantity: number) => void;
  restoreQuantity: (line: number) => void;
  clearPendingFocus: () => void;
};

/** Préparation en cours. Une nouvelle préparation annule la précédente. */
let current: AbortController | null = null;

export const useDeckStore = create<DeckState>((set) => ({
  text: "",
  status: "idle",
  entries: [],
  problems: [],
  pendingFocusLine: null,
  setText: (text) => set({ text }),
  prepare: async (text) => {
    current?.abort();
    current = new AbortController();
    const { signal } = current;

    const { entries: lines, problems } = parseDecklist(text);
    const initial = (line: DeckLine): DeckEntry => ({
      line,
      card: null,
      fallback: false,
      ...(line.quantity > 0 ? { lastNonZero: line.quantity } : {}),
    });
    set({ status: "loading", problems, pendingFocusLine: null, entries: lines.map(initial) });
    try {
      const { results } = await findCards(
        lines.map((line) => ({ name: line.name, set: line.set, number: line.number })),
        { signal },
      );
      if (signal.aborted) return;
      const entries = lines.map((line, index) => ({
        ...initial(line),
        card: results[index]?.card ?? null,
        fallback: results[index]?.fallback ?? false,
      }));
      set({ status: "ready", entries });
    } catch {
      if (!signal.aborted) set({ status: "error", entries: [] });
    }
  },
  setQuantity: (line, quantity) =>
    set((state) => {
      const entry = state.entries.find((candidate) => candidate.line.line === line);
      if (!entry || entry.line.quantity === quantity) return state;
      const entries = state.entries.map((candidate) =>
        candidate.line.line === line
          ? {
              ...candidate,
              line: { ...candidate.line, quantity },
              // La valeur à reprendre est celle juste avant le passage à 0.
              ...(quantity === 0 && candidate.line.quantity > 0
                ? { lastNonZero: candidate.line.quantity }
                : {}),
            }
          : candidate,
      );
      return {
        entries,
        pendingFocusLine: quantity === 0 ? line : state.pendingFocusLine,
      };
    }),
  restoreQuantity: (line) =>
    set((state) => {
      const entry = state.entries.find((candidate) => candidate.line.line === line);
      if (!entry || entry.line.quantity !== 0) return state;
      const quantity = restoreQuantityValue(entry.lastNonZero);
      return {
        entries: state.entries.map((candidate) =>
          candidate.line.line === line
            ? { ...candidate, line: { ...candidate.line, quantity }, lastNonZero: quantity }
            : candidate,
        ),
        pendingFocusLine: line,
      };
    }),
  clearPendingFocus: () => set({ pendingFocusLine: null }),
}));
