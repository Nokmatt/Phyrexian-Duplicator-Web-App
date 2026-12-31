import { create } from "zustand";
import { readCardBack, toCardBack, writeCardBack } from "../adapters/card-back.ts";

type BackState = {
  /** Adresse, dans cette page, du dos choisi par la personne. Rien : le dos classique. */
  url: string | null;
  failed: boolean;
  load: () => Promise<void>;
  choose: (file: Blob) => Promise<void>;
  clear: () => Promise<void>;
};

let isLoaded = false;

export const useBackStore = create<BackState>()((set, get) => {
  const show = (back: Blob | null) => {
    const { url } = get();
    if (url) URL.revokeObjectURL(url);
    set({ url: back && URL.createObjectURL(back), failed: false });
  };
  return {
    url: null,
    failed: false,
    load: async () => {
      if (isLoaded) return;
      isLoaded = true;
      const back = await readCardBack().catch(() => null);
      // Un choix fait pendant la lecture passe avant.
      if (back && get().url === null) show(back);
    },
    choose: async (file) => {
      try {
        const back = await toCardBack(file);
        // Gardé d'abord, montré ensuite : ce qui se voit survit à un rechargement.
        // Sans mémoire dans le navigateur, le dos vaut pour cette visite.
        await writeCardBack(back).catch(() => {});
        show(back);
      } catch {
        set({ failed: true });
      }
    },
    clear: async () => {
      await writeCardBack(null).catch(() => {});
      show(null);
    },
  };
});
