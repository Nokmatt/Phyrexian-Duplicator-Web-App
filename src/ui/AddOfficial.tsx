import { type FormEvent, useEffect, useRef, useState } from "react";
import type { NamedCard } from "../adapters/card-search.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { appendCard, isWritableName } from "../domain/creation.ts";
import { parseQuantity } from "../domain/quantity.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./AddCard.module.css";
import { CardSearch } from "./CardSearch.tsx";
import fields from "./IncubatorPage.module.css";
import { ActionIcon, CloseIcon } from "./icons.tsx";

const NONE: readonly NamedCard[] = [];

/** Une carte officielle rejoint le deck par son nom. Ses visuels se cherchent ensuite, comme pour toute la liste. */
export default function AddOfficial({ onClose }: { onClose: () => void }) {
  const texts = useIncubatorTexts();
  const t = texts.addOfficial;
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  /** La carte prise dans les propositions : la liste reçoit son nom anglais, que toutes les sources connaissent. */
  const [chosen, setChosen] = useState<NamedCard | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState<"name" | "quantity" | null>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const written = chosen?.card.name ?? name.trim().replace(/\s+/g, " ");
    const count = parseQuantity(quantity);
    if (!written || !isWritableName(written)) return setError("name");
    if (!count) return setError("quantity");
    const { text, setText, prepare } = useDeckStore.getState();
    const list = appendCard(text, `${count} ${written}`);
    setText(list);
    void prepare(list);
    dialog.current?.close();
  };
  const art = chosen?.card.faces[0]?.previewUrl;
  return (
    <dialog
      aria-labelledby="add-official-title"
      className={styles.dialog}
      onClose={onClose}
      onKeyDown={(event) => event.stopPropagation()}
      ref={dialog}
    >
      <div className={styles.head}>
        <h2 id="add-official-title">{t.title}</h2>
        <button aria-label={texts.arts.close} onClick={() => dialog.current?.close()} type="button">
          <CloseIcon />
        </button>
      </div>
      <form className={styles.official} noValidate onSubmit={add}>
        <div className={fields.fields}>
          <CardSearch
            label={t.name}
            onChange={(value) => {
              setName(value);
              setChosen(null);
              setError(null);
            }}
            onChoose={(card) => {
              setName(card.name);
              setChosen(card);
              setError(null);
            }}
            proposed={NONE}
            value={name}
          />
          <p className={fields.hint}>{t.hint}</p>
          <label>
            <span>{texts.quantity}</span>
            <input
              className={fields.quantity}
              inputMode="numeric"
              onChange={(event) => setQuantity(event.target.value)}
              value={quantity}
            />
          </label>
          {error && (
            <p className={fields.error} role="alert">
              {texts.errors[error]}
            </p>
          )}
          <div className={fields.actions}>
            <button data-variant="primary" type="submit">
              <ActionIcon action="add" />
              {texts.addToDeck}
            </button>
          </div>
        </div>
        {art && <img alt={chosen?.name} className={styles.chosen} src={art} />}
      </form>
    </dialog>
  );
}
