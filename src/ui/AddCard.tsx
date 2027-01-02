import { type FormEvent, useEffect, useRef, useState } from "react";
import { useCreationsStore } from "../app/creations-store.ts";
import { useDeckStore } from "../app/deck-store.ts";
import {
  CREATION_TYPES,
  type CreationType,
  isWritableName,
  MAX_CREATION_NAME,
} from "../domain/creation.ts";
import { parseQuantity } from "../domain/quantity.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./AddCard.module.css";
import { FaceSlot } from "./FaceSlot.tsx";
import fields from "./IncubatorPage.module.css";
import { ActionIcon, CloseIcon } from "./icons.tsx";
import { usePastedImage } from "./pasted-image.ts";
import { Straighten } from "./Straighten.tsx";
import { useFace } from "./use-face.ts";

/** « mon_dragon-2.png » devient « mon dragon 2 ». Un nom que la liste ne sait pas écrire reste vide. */
function nameOfFile(file: Blob): string {
  if (!(file instanceof File)) return "";
  const name = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[_\s-]+/g, " ")
    .trim()
    .slice(0, MAX_CREATION_NAME);
  return isWritableName(name) ? name : "";
}

/** Une image de l'appareil devient une carte du deck. Tout le reste est facultatif. */
export function AddCard({ onClose }: { onClose: () => void }) {
  const texts = useIncubatorTexts();
  const t = texts.addCard;
  const dialog = useRef<HTMLDialogElement>(null);
  const front = useFace();
  const [name, setName] = useState("");
  /** Le nom du fichier sert quand la personne n'en écrit pas. */
  const [fileName, setFileName] = useState("");
  const [type, setType] = useState<CreationType | "">("");
  const [quantity, setQuantity] = useState("1");
  const [isTurning, setTurning] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<keyof typeof texts.errors | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => element?.close();
  }, []);

  const choose = async (file: Blob) => {
    try {
      await front.choose(file);
      setFileName(nameOfFile(file));
      setError(null);
    } catch {
      setError("file");
    }
  };
  usePastedImage((image) => {
    if (!isTurning) void choose(image);
  });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    const written = name.trim().replace(/\s+/g, " ") || fileName || t.unnamed;
    const count = parseQuantity(quantity);
    const image = await front.read();
    if (!image) return setError("image");
    if (!isWritableName(written)) return setError("nameFormat");
    if (!count) return setError("quantity");
    setBusy(true);
    try {
      const creation = await useCreationsStore
        .getState()
        .add({ name: written, typeLine: type ? CREATION_TYPES[type] : "" }, [image]);
      void useDeckStore.getState().addCreation(creation, count);
      dialog.current?.close();
    } catch {
      setError("storage");
      setBusy(false);
    }
  };

  return (
    <dialog
      aria-labelledby="add-card-title"
      className={styles.dialog}
      onClose={onClose}
      onKeyDown={(event) => event.stopPropagation()}
      ref={dialog}
    >
      <div className={styles.head}>
        <h2 id="add-card-title">{t.title}</h2>
        <button aria-label={texts.arts.close} onClick={() => dialog.current?.close()} type="button">
          <CloseIcon />
        </button>
      </div>
      <form className={styles.form} noValidate onSubmit={(event) => void save(event)}>
        {isTurning && front.source ? (
          <Straighten
            onCancel={() => setTurning(false)}
            onDone={(straight) => {
              front.show(straight);
              setTurning(false);
            }}
            onFail={() => setError("file")}
            photo={front.source}
          />
        ) : (
          <FaceSlot
            image={front.image}
            label={texts.image}
            onChoose={choose}
            onStraighten={() => setTurning(true)}
          />
        )}
        <div className={fields.fields}>
          <label>
            <span>{t.name}</span>
            <input
              autoComplete="off"
              maxLength={MAX_CREATION_NAME}
              onChange={(event) => setName(event.target.value)}
              placeholder={fileName}
              value={name}
            />
          </label>
          <label>
            <span>{t.type}</span>
            <select
              onChange={(event) => setType(event.target.value as CreationType | "")}
              value={type}
            >
              <option value="">{t.noType}</option>
              {(Object.keys(CREATION_TYPES) as CreationType[]).map((each) => (
                <option key={each} value={each}>
                  {texts.types[each]}
                </option>
              ))}
            </select>
          </label>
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
            <button data-variant="primary" disabled={isBusy} type="submit">
              <ActionIcon action="prepare" />
              {texts.addToDeck}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
