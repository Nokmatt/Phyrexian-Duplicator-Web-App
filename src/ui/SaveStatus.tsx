import { useDeckStore } from "../app/deck-store.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./DuplicatorPage.module.css";
import { CheckIcon } from "./icons.tsx";

/** L'état d'enregistrement, discret, à droite du titre. */
export function SaveStatus() {
  const texts = useTexts().save;
  const isSaved = useDeckStore((state) => state.saveState === "saved");
  return (
    <div className={styles.saveStatus}>
      {isSaved && <CheckIcon />}
      <span aria-live="polite">{isSaved ? texts.saved : texts.unsaved}</span>
    </div>
  );
}

/** Ce qui empêche d'enregistrer, avec quoi faire. */
export function SaveAlerts() {
  const texts = useTexts().save;
  const { saveState, saveCorrupt, externalChange, reloadExternal } = useDeckStore();
  return (
    <>
      {saveState === "unavailable" && (
        <p className={styles.error} role="alert">
          {texts.unavailable}
        </p>
      )}
      {saveState === "blocked" && (
        <p className={styles.error} role="alert">
          {texts.blocked}
        </p>
      )}
      {saveCorrupt && (
        <p className={styles.error} role="alert">
          {texts.corrupt}
        </p>
      )}
      {externalChange && (
        <div className={styles.external}>
          <p className={styles.error} role="alert">
            {texts.externalChanged}
          </p>
          <button type="button" onClick={() => void reloadExternal()}>
            {texts.reload}
          </button>
        </div>
      )}
    </>
  );
}
