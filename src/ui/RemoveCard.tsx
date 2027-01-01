import { useEffect, useRef } from "react";
import { useTexts } from "../i18n/language.ts";
import { Confirm } from "./Confirm.tsx";
import styles from "./RemoveCard.module.css";

type Props = {
  name: string;
  /** La question posée. Absente : celle du deck. */
  text?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/** La question avant de supprimer une carte, au-dessus de la page ou de la fenêtre des visuels. */
export function RemoveCard({ name, text, onConfirm, onCancel }: Props) {
  const texts = useTexts().duplicator;
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      aria-label={texts.remove(name)}
      className={styles.dialog}
      onClick={(event) => {
        // Le clic ne doit pas atteindre la fenêtre des visuels. Sur le fond, il annule.
        event.stopPropagation();
        if (event.target === ref.current) onCancel();
      }}
      onClose={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onKeyDownCapture={(event) => {
        // Sans cela, le navigateur fermerait aussi la fenêtre des visuels.
        if (event.key === "Escape") event.preventDefault();
      }}
      ref={ref}
    >
      <Confirm
        confirmLabel={texts.removeLabel}
        onCancel={onCancel}
        onConfirm={onConfirm}
        text={text ?? texts.removeConfirm(name)}
      />
    </dialog>
  );
}
