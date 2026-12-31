import { type KeyboardEvent, useEffect, useRef } from "react";
import { useTexts } from "../i18n/language.ts";
import styles from "./LibraryPage.module.css";

/** Le focus entre à l'ouverture, puis revient d'où il venait. */
export function useBorrowedFocus<Element extends HTMLElement>() {
  const target = useRef<Element>(null);
  useEffect(() => {
    const previous = document.activeElement;
    target.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return target;
}

export const closeOnEscape = (onCancel: () => void) => (event: KeyboardEvent) => {
  if (event.key === "Escape") onCancel();
};

type ConfirmProps = {
  text: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
};
/** Une question avant une action sans retour. */
export function Confirm({ text, confirmLabel, onConfirm, onCancel }: ConfirmProps) {
  const texts = useTexts().library;
  // « Annuler » d'abord : une touche Entrée de trop ne supprime rien.
  const cancelButton = useBorrowedFocus<HTMLButtonElement>();
  return (
    <div className={styles.sheet} onKeyDown={closeOnEscape(onCancel)} role="alert">
      <p>{text}</p>
      <button onClick={onCancel} ref={cancelButton} type="button">
        {texts.cancel}
      </button>
      <button data-variant="primary" onClick={onConfirm} type="button">
        {confirmLabel ?? texts.confirm}
      </button>
    </div>
  );
}
