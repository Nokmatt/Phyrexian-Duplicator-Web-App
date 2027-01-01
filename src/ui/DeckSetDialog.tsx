import { useEffect, useRef, useState } from "react";
import { knownPrintings, useDeckStore } from "../app/deck-store.ts";
import { deckProgress } from "../app/printings-queue.ts";
import { usePrintingsStore } from "../app/printings-store.ts";
import { availableSets, planDeckSet } from "../domain/deck-set.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./DeckSet.module.css";
import { SetPicker } from "./SetPicker.tsx";
import { Toggle } from "./Toggle.tsx";

/** Choisir une extension, voir ce qui changerait, puis l'appliquer à tout le deck. */
export function DeckSetDialog({ onClose }: { onClose: () => void }) {
  const all = useTexts();
  const texts = all.duplicator.deckSet;
  const { entries, manualLines, readEditions, applyDeckSet, randomDeck } = useDeckStore();
  // Chaque édition lue met à jour la liste et les nombres.
  const { total, done } = deckProgress(usePrintingsStore());
  const [set, setSet] = useState("");
  const [keepChosen, setKeepChosen] = useState(true);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    readEditions();
  }, [readEditions]);

  const sets = availableSets(entries, knownPrintings);
  const plan =
    set === ""
      ? null
      : planDeckSet(entries, knownPrintings, set, {
          keepChosen,
          manualLines: new Set(manualLines),
        });
  const close = () => ref.current?.close();

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: au clavier, Échap et « Annuler » ferment déjà.
    <dialog
      aria-label={texts.title}
      className={styles.dialog}
      onClick={(event) => {
        if (event.target === ref.current) close();
      }}
      onClose={onClose}
      ref={ref}
    >
      <div className={styles.body}>
        <h2>{texts.title}</h2>
        {done < total && <p className={styles.note}>{texts.reading(total - done)}</p>}
        {sets.length > 0 ? (
          <SetPicker
            detail={(code) =>
              texts.count(code, sets.find((each) => each.code === code)?.count ?? 0)
            }
            onChoose={setSet}
            placeholder={texts.choose}
            sets={sets}
            value={set}
          />
        ) : (
          done === total && <p>{texts.none}</p>
        )}
        <div role="status">
          {plan && (
            <>
              <p>{texts.summary(plan.changes.length, plan.unchanged)}</p>
              {plan.chosen > 0 && (
                <p>{keepChosen ? texts.kept(plan.chosen) : texts.replaced(plan.chosen)}</p>
              )}
            </>
          )}
        </div>
        <Toggle checked={keepChosen} icon="save" onChange={setKeepChosen}>
          {texts.keep}
        </Toggle>
        <div className={styles.foot}>
          <button onClick={close} type="button">
            {all.library.cancel}
          </button>
          <button
            // Avant la fin, seules les cartes déjà lues changeraient.
            disabled={sets.length === 0 || done < total}
            onClick={() => {
              randomDeck(keepChosen);
              close();
            }}
            title={texts.randomHint}
            type="button"
          >
            {texts.random}
          </button>
          <button
            data-variant="primary"
            disabled={!plan || plan.changes.length === 0}
            onClick={() => {
              applyDeckSet(set, keepChosen);
              close();
            }}
            type="button"
          >
            {texts.apply}
          </button>
        </div>
      </div>
    </dialog>
  );
}
