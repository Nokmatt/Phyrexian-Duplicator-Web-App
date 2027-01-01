import type { ReactNode } from "react";
import { useTexts } from "../i18n/language.ts";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";

type Props = {
  quantity: string;
  onQuantity: (quantity: string) => void;
  isBusy: boolean;
  onKeep: () => void;
  /** Ce qui s'est passé : une erreur à corriger, ou la carte rangée. */
  children: ReactNode;
};

/** La fin des deux formulaires : combien, et où va la carte. */
export function SaveBar({ quantity, onQuantity, isBusy, onKeep, children }: Props) {
  const texts = useTexts().incubator;
  return (
    <>
      <label>
        <span>{texts.quantity}</span>
        <input
          className={styles.quantity}
          inputMode="numeric"
          onChange={(event) => onQuantity(event.target.value)}
          value={quantity}
        />
      </label>
      <div className={styles.actions}>
        <button data-variant="primary" disabled={isBusy} type="submit">
          <ActionIcon action="prepare" />
          {texts.addToDeck}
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
