import { create } from "zustand";
import { deleteCreation, readCreations, saveCreation, shownUrl } from "../adapters/creations.ts";
import { isCreationUrl } from "../domain/card.ts";
import type { Creation } from "../domain/creation.ts";

type CreationsState = {
  /** `null` tant qu'elles ne sont pas lues. */
  creations: Creation[] | null;
  /** Le navigateur refuse de garder des images. */
  unavailable: boolean;
  load: () => Promise<void>;
  add: (creation: Pick<Creation, "name" | "typeLine">, images: Blob[]) => Promise<Creation>;
  remove: (id: string) => Promise<void>;
};

export const useCreationsStore = create<CreationsState>()((set, get) => ({
  creations: null,
  unavailable: false,
  load: async () => {
    try {
      set({ creations: await readCreations(), unavailable: false });
    } catch {
      set({ creations: [], unavailable: true });
    }
  },
  add: async (creation, images) => {
    const saved = await saveCreation(creation, images);
    set({ creations: [saved, ...(get().creations ?? [])] });
    return saved;
  },
  remove: async (id) => {
    await deleteCreation(id);
    set({ creations: (get().creations ?? []).filter((each) => each.id !== id) });
  },
}));

/** Les créations se lisent à la première carte qui en a besoin : la plupart des decks n'en ont pas. */
function loadThenShow(url: string) {
  if (isCreationUrl(url)) queueMicrotask(() => void useCreationsStore.getState().load());
  return shownUrl(url);
}

/** Traduit l'adresse d'une image pour l'écran, et la redonne quand les créations sont lues. */
export function useShownUrl(): (url: string) => string | undefined {
  const creations = useCreationsStore((state) => state.creations);
  return creations ? shownUrl : loadThenShow;
}
