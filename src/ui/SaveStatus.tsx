import { useDeckStore } from "../app/deck-store.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./DuplicatorPage.module.css";

export function SaveStatus() {
  const texts = useTexts().save;
  const { saveState, saveCorrupt, externalChange, reloadExternal } = useDeckStore();
  return (
    <div className={styles.saveStatus}>
      <p className={styles.hint} aria-live="polite">
        {saveState === "saved" ? texts.saved : texts.unsaved}
      </p>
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
        <>
          <p className={styles.error} role="alert">
            {texts.externalChanged}
          </p>
          <button type="button" onClick={() => void reloadExternal()}>
            {texts.reload}
          </button>
        </>
      )}
    </div>
  );
}
