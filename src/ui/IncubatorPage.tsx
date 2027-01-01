import { Link } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { toCardImage } from "../adapters/card-back.ts";
import { useCreationsStore, useShownUrl } from "../app/creations-store.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { cardGroup } from "../domain/card-type.ts";
import {
  CREATION_TYPES,
  type Creation,
  type CreationType,
  creationUrl,
  isWritableName,
  MAX_CREATION_NAME,
} from "../domain/creation.ts";
import { parseQuantity } from "../domain/quantity.ts";
import { useTexts } from "../i18n/language.ts";
import { type FaceImage, FaceSlot } from "./FaceSlot.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { PageTitle } from "./PageTitle.tsx";
import { RemoveCard } from "./RemoveCard.tsx";
import { SectionHeading } from "./SectionHeading.tsx";
import { Toggle } from "./Toggle.tsx";

type Message =
  | { kind: "error"; reason: "name" | "nameFormat" | "image" | "quantity" | "storage" | "file" }
  | { kind: "added"; name: string; quantity: number }
  | { kind: "kept"; name: string }
  | null;

/** Le même emplacement reçoit une image choisie, déposée ou remplacée. */
function useFace() {
  const [image, setImage] = useState<FaceImage | null>(null);
  const url = image?.url;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const choose = async (file: Blob) => {
    const blob = await toCardImage(file);
    setImage({ blob, url: URL.createObjectURL(blob) });
  };
  return { image, choose, clear: () => setImage(null) };
}

export function IncubatorPage() {
  const all = useTexts();
  const texts = all.incubator;
  const { creations, unavailable, load, add, remove } = useCreationsStore();
  const { loadProject, addCreation } = useDeckStore();
  const shownUrl = useShownUrl();
  const [name, setName] = useState("");
  const [type, setType] = useState<CreationType>("creatures");
  const [quantity, setQuantity] = useState("1");
  const [isDouble, setDouble] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [removing, setRemoving] = useState<Creation | null>(null);
  const [isBusy, setBusy] = useState(false);
  const front = useFace();
  const back = useFace();

  useEffect(() => {
    void load();
  }, [load]);

  const choose = (face: typeof front) => async (file: Blob) => {
    try {
      await face.choose(file);
      setMessage(null);
    } catch {
      setMessage({ kind: "error", reason: "file" });
    }
  };

  const putInDeck = async (creation: Creation, count: number) => {
    // Après un rechargement, le deck en cours est encore dans le stockage.
    await loadProject();
    // La préparation continue pendant que la personne reste ici.
    void addCreation(creation, count);
    setMessage({ kind: "added", name: creation.name, quantity: count });
  };

  const save = async (addToDeck: boolean) => {
    const written = name.trim().replace(/\s+/g, " ");
    const count = parseQuantity(quantity);
    const images = [front.image, ...(isDouble ? [back.image] : [])].flatMap((face) =>
      face ? [face.blob] : [],
    );
    const fail = (reason: Extract<Message, { kind: "error" }>["reason"]) =>
      setMessage({ kind: "error", reason });
    if (!written) return fail("name");
    if (!isWritableName(written)) return fail("nameFormat");
    if (images.length < (isDouble ? 2 : 1)) return fail("image");
    if (addToDeck && !count) return fail("quantity");
    setBusy(true);
    try {
      const creation = await add({ name: written, typeLine: CREATION_TYPES[type] }, images);
      if (addToDeck && count) await putInDeck(creation, count);
      else setMessage({ kind: "kept", name: creation.name });
      setName("");
      setQuantity("1");
      setDouble(false);
      front.clear();
      back.clear();
    } catch {
      fail("storage");
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isBusy) void save(true);
  };

  return (
    <>
      <PageTitle
        slogan={all.layout.slogans.incubator}
        title={all.layout.incubator}
        tool="incubator"
      />
      <SectionHeading title={texts.newCard} />
      <form className={styles.form} noValidate onSubmit={submit}>
        <div className={styles.faces}>
          <FaceSlot
            image={front.image}
            label={isDouble ? texts.front : texts.image}
            onChoose={choose(front)}
          />
          {isDouble && <FaceSlot image={back.image} label={texts.back} onChoose={choose(back)} />}
        </div>
        <div className={styles.fields}>
          <label>
            <span>{texts.name}</span>
            <input
              autoComplete="off"
              maxLength={MAX_CREATION_NAME}
              onChange={(event) => setName(event.target.value)}
              value={name}
            />
          </label>
          <label>
            <span>{texts.type}</span>
            <select onChange={(event) => setType(event.target.value as CreationType)} value={type}>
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
              className={styles.quantity}
              inputMode="numeric"
              onChange={(event) => setQuantity(event.target.value)}
              value={quantity}
            />
          </label>
          <div>
            <Toggle checked={isDouble} icon="duplex" onChange={setDouble}>
              {texts.double}
            </Toggle>
          </div>
          <p className={styles.hint}>{texts.hint}</p>
          <div className={styles.actions}>
            <button data-variant="primary" disabled={isBusy} type="submit">
              <ActionIcon action="prepare" />
              {texts.addToDeck}
            </button>
            <button disabled={isBusy} onClick={() => void save(false)} type="button">
              <ActionIcon action="save" />
              {texts.keep}
            </button>
          </div>
          {message?.kind === "error" && (
            <p className={styles.error} role="alert">
              {texts.errors[message.reason]}
            </p>
          )}
          <p className={styles.message} role="status">
            {message?.kind === "added" && (
              <>
                {texts.added(message.quantity, message.name)} <Link to="/">{texts.seeDeck}</Link>
              </>
            )}
            {message?.kind === "kept" && texts.kept(message.name)}
          </p>
        </div>
      </form>

      <SectionHeading title={texts.mine}>
        {creations && creations.length > 0 && (
          <span className={styles.hint}>{texts.count(creations.length)}</span>
        )}
      </SectionHeading>
      {unavailable ? (
        <p className={styles.error} role="alert">
          {texts.errors.storage}
        </p>
      ) : creations?.length === 0 ? (
        <p className={styles.hint}>{texts.empty}</p>
      ) : (
        <ul className={styles.mine}>
          {creations?.map((creation) => (
            <li key={creation.id}>
              <img alt="" height={680} src={shownUrl(creationUrl(creation.id, 0))} width={488} />
              <h3>{creation.name}</h3>
              <p className={styles.hint}>
                {texts.types[cardGroup(creation.typeLine) as CreationType]}
              </p>
              <div className={styles.actions}>
                <button
                  aria-label={texts.addNamed(creation.name)}
                  onClick={() => void putInDeck(creation, 1)}
                  type="button"
                >
                  <ActionIcon action="prepare" />
                  {texts.add}
                </button>
                <button
                  aria-haspopup="dialog"
                  aria-label={texts.remove(creation.name)}
                  onClick={() => setRemoving(creation)}
                  title={texts.remove(creation.name)}
                  type="button"
                >
                  <ActionIcon action="delete" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <RemoveCard
          name={removing.name}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            void remove(removing.id);
            setRemoving(null);
          }}
          text={texts.removeConfirm(removing.name)}
        />
      )}
    </>
  );
}
