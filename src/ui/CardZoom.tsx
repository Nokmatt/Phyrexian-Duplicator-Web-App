import { useEffect, useId, useRef } from "react";
import type { CardFace } from "../domain/card.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./CardZoom.module.css";
import { CloseIcon } from "./icons.tsx";

/** Une carte en grand. Le navigateur gère Échap, garde le focus dedans et le rend à la fermeture. */
export function CardZoom({ face, onClose }: { face: CardFace; onClose: () => void }) {
  const texts = useTexts().duplicator;
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    // Un clic sur le fond vise la fenêtre elle-même, jamais son contenu.
    const closeOutside = (event: MouseEvent) => {
      if (event.target === element) element.close();
    };
    element.addEventListener("click", closeOutside);
    return () => {
      element.removeEventListener("click", closeOutside);
      element.close();
    };
  }, []);
  return (
    <dialog aria-labelledby={title} className={styles.dialog} onClose={onClose} ref={dialog}>
      <div className={styles.content}>
        <div className={styles.head}>
          <h2 id={title}>{face.name}</h2>
          <button aria-label={texts.close} onClick={() => dialog.current?.close()} type="button">
            <CloseIcon />
          </button>
        </div>
        <img alt={face.name} height={680} src={face.previewUrl} width={488} />
      </div>
    </dialog>
  );
}
