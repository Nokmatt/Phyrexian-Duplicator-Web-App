import type { ReactNode } from "react";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { Toggle } from "./Toggle.tsx";

/** Rien dans le deck, une carte de plus, ou un nouveau visuel pour une carte qui y est déjà. */
export type Place =
  { kind: "keep" } | { kind: "replace"; isAll: boolean } | { kind: "add"; quantity: string };
/** « missing » : une carte introuvable, à remplir. Un nombre : les exemplaires d'une carte du deck à refaire. */
export type Target = "missing" | number | null;

type Props = {
  quantity: string;
  onQuantity: (quantity: string) => void;
  isBusy: boolean;
  onPlace: (place: Place) => void;
  /** Où ce visuel peut aller dans le deck. */
  target: Target;
  /** Le visuel va à tous les exemplaires de la carte, ou à un seul. */
  isAll: boolean;
  onAll: (isAll: boolean) => void;
  /** Ce qui s'est passé : une erreur à corriger, ou la carte rangée. */
  children: ReactNode;
};

/** La fin des deux formulaires : combien, et où va la carte. */
export function SaveBar({
  quantity,
  onQuantity,
  isBusy,
  onPlace,
  target,
  isAll,
  onAll,
  children,
}: Props) {
  const texts = useIncubatorTexts();
  const isCard = typeof target === "number";
  const add = (
    <button
      data-variant={isCard ? undefined : "primary"}
      disabled={isBusy}
      {...(isCard
        ? { onClick: () => onPlace({ kind: "add", quantity }), type: "button" }
        : { type: "submit" })}
    >
      <ActionIcon action="prepare" />
      {texts.addOwn}
    </button>
  );
  return (
    <>
      {target !== "missing" && (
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
        {target && (
          <button data-variant="primary" disabled={isBusy} type="submit">
            <ActionIcon action="fullArt" />
            {isCard ? texts.remake.replace : texts.remake.apply}
          </button>
        )}
        {target !== "missing" && add}
        <button disabled={isBusy} onClick={() => onPlace({ kind: "keep" })} type="button">
          <ActionIcon action="save" />
          {texts.keep}
        </button>
      </div>
      {isCard && target > 1 && (
        <div className={styles.actions}>
          <Toggle checked={isAll} icon="duplicate" onChange={onAll}>
            {texts.remake.all}
          </Toggle>
        </div>
      )}
      {children}
    </>
  );
}
