import { create } from "zustand";

/** Affichages du deck. « normal » est celui de départ. */
export const VIEWS = ["large", "normal", "small", "rows"] as const;
export type View = (typeof VIEWS)[number];

const KEY = "phyrexian-foundry:view";

export const toView = (value: unknown): View => VIEWS.find((view) => view === value) ?? "normal";

function readStored(): View {
  try {
    return toView(localStorage.getItem(KEY));
  } catch {
    return "normal";
  }
}

type ViewState = { view: View; setView: (view: View) => void };

export const useViewStore = create<ViewState>()((set) => ({
  view: readStored(),
  setView: (view) => {
    set({ view });
    try {
      localStorage.setItem(KEY, view);
    } catch {
      // L'affichage vaut alors pour cette visite seulement.
    }
  },
}));
