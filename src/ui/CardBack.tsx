import { useRef } from "react";
import { useBackStore } from "../app/back-store.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./CardBack.module.css";

/** Le dos des cartes à une seule face, en recto verso. */
export function CardBack() {
  const texts = useTexts().print.back;
  const { url, failed, choose, clear } = useBackStore();
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.back}>
      {url && <img alt={texts.current} src={url} />}
      <div className={styles.actions}>
        <button onClick={() => file.current?.click()} type="button">
          {url ? texts.change : texts.choose}
        </button>
        {url && (
          <button onClick={() => void clear()} type="button">
            {texts.classic}
          </button>
        )}
      </div>
      <input
        accept="image/png,image/jpeg,image/webp"
        aria-label={texts.choose}
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) void choose(chosen);
        }}
        ref={file}
        type="file"
      />
      {failed && <p role="alert">{texts.failed}</p>}
    </div>
  );
}
