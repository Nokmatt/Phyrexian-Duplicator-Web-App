import type { ReactNode } from "react";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";

type Props = {
  quantity: string;
  onQuantity: (quantity: string) => void;
  isBusy: boolean;
  onKeep: () => void;
  /** La carte du deck qui reçoit ce visuel : il n'y a alors plus de quantité à choisir. */
  target?: string | undefined;
  /** Ce qui s'est passé : une erreur à corriger, ou la carte rangée. */
  children: ReactNode;
};

/** La fin des deux formulaires : combien, et où va la carte. */
export function SaveBar({ quantity, onQuantity, isBusy, onKeep, target, children }: Props) {
  const texts = useIncubatorTexts();
  return (
    <>
      {target === undefined && (
        <label>
          <span>{texts.quantity}</span>
          <input
            className={styles.quantity}
            inputMode="numeric"
            onChange={(event) => onQuantity(event.target.value)}
            value={quantity}
          />
        </label>
      )}
      <div className={styles.actions}>
        <button data-variant="primary" disabled={isBusy} type="submit">
          <ActionIcon action="prepare" />
          {target === undefined ? texts.addToDeck : texts.remake.apply}
        </button>
        <button disabled={isBusy} onClick={onKeep} type="button">
          <ActionIcon action="save" />
          {texts.keep}
        </button>
      </div>
      {children}
    </>
  );
}
