import { lazy, Suspense, useState } from "react";
import { useDeckStore } from "../app/deck-store.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./DeckSet.module.css";

/** À part : la page s'ouvre sans attendre cette fenêtre. */
const DeckSetDialog = lazy(async () => ({
  default: (await import("./DeckSetDialog.tsx")).DeckSetDialog,
}));

/** Le bouton « Une extension pour tout le deck », et le retour en arrière. */
export function DeckSet() {
  const texts = useTexts().duplicator.deckSet;
  const canUndo = useDeckStore((state) => state.deckSetUndo !== null);
  const undo = useDeckStore((state) => state.undoDeckSet);
  const [isOpen, setOpen] = useState(false);
  return (
    <div className={styles.actions}>
      <button aria-haspopup="dialog" onClick={() => setOpen(true)} type="button">
        {texts.title}
      </button>
      {canUndo && (
        <button onClick={undo} type="button">
          {texts.undo}
        </button>
      )}
      {isOpen && (
        <Suspense fallback={null}>
          <DeckSetDialog onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
