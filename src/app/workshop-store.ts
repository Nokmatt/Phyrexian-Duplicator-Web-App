import { create } from "zustand";
import type { Card } from "../domain/card.ts";
import type { OnlyFace } from "../domain/faces.ts";

/** Une carte du deck à refaire dans Incubator, et l'endroit où elle reviendra. */
export type RemakeRequest = {
  line: number;
  /** Le nom écrit sur cette ligne : si la liste change entre-temps, la carte ne va pas ailleurs. */
  name: string;
  /** Exemplaire visé ; `null` pour tous. */
  copy: number | null;
  face: OnlyFace;
  /** `null` : carte introuvable, à créer de toutes pièces. */
  card: Card | null;
};

export const useWorkshopStore = create<{
  request: RemakeRequest | null;
  /** Déjà dans l'éditeur : revenir d'un autre onglet reprend le brouillon, sans tout relire. */
  isOpen: boolean;
}>()(() => ({ request: null, isOpen: false }));
