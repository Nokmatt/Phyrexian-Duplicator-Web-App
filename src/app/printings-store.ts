import { create } from "zustand";
import { searchSource } from "../adapters/all-printings.ts";
import { createPrintingsQueue, NO_SEARCH, type PrintingsState } from "./printings-queue.ts";

/** Les éditions déjà lues, gardées pour la visite et partagées par la préparation et la galerie. */
export const usePrintingsStore = create<PrintingsState>(() => NO_SEARCH);

export const printingsQueue = createPrintingsQueue({
  search: searchSource,
  onChange: (state) => usePrintingsStore.setState(state),
});
