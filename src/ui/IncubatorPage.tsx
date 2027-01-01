import { Link } from "@tanstack/react-router";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { readArt } from "../adapters/creations.ts";
import { useCreationsStore, useShownUrl } from "../app/creations-store.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { cardGroup } from "../domain/card-type.ts";
import {
  type Creation,
  type CreationType,
  creationUrl,
  isWritableName,
} from "../domain/creation.ts";
import { parseQuantity } from "../domain/quantity.ts";
import type { Scene } from "../domain/scene.ts";
import { useTexts } from "../i18n/language.ts";
import { ImageForm } from "./ImageForm.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { RemoveCard } from "./RemoveCard.tsx";
import { SceneForm } from "./SceneForm.tsx";
import { SectionHeading } from "./SectionHeading.tsx";

type Reason = "name" | "nameFormat" | "image" | "quantity" | "storage" | "file";
type Message =
  | { kind: "error"; reason: Reason }
  | { kind: "added"; name: string; quantity: number }
  | { kind: "kept"; name: string }
  | null;

/** Range une carte, et l'ajoute au deck si une quantité est donnée. Faux : il reste à corriger. */
export type SaveCard = (card: {
  name: string;
  typeLine: string;
  quantity: string | null;
  /** Absent : il manque une image. */
  render: (() => Promise<{ images: Blob[]; scene?: Scene; art?: Blob }>) | null;
}) => Promise<boolean>;

export function IncubatorPage() {
  const texts = useTexts().incubator;
  const { creations, unavailable, load, add, remove } = useCreationsStore();
  const { loadProject, addCreation } = useDeckStore();
  const shownUrl = useShownUrl();
  const [mode, setMode] = useState<"draw" | "image">("draw");
  const [message, setMessage] = useState<Message>(null);
  const [removing, setRemoving] = useState<Creation | null>(null);
  const [isBusy, setBusy] = useState(false);
  /** Une création reprise remplace l'éditeur ouvert. */
  const [edited, setEdited] = useState<{
    key: string;
    work: ComponentProps<typeof SceneForm>["initial"];
  }>({ key: "draft", work: null });
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const putInDeck = async (creation: Creation, count: number) => {
    // Après un rechargement, le deck en cours est encore dans le stockage.
    await loadProject();
    // La préparation continue pendant que la personne reste ici.
    void addCreation(creation, count);
    setMessage({ kind: "added", name: creation.name, quantity: count });
  };

  const save: SaveCard = async ({ name, typeLine, quantity, render }) => {
    if (isBusy) return false;
    const fail = (reason: Reason) => {
      setMessage({ kind: "error", reason });
      return false;
    };
    const written = name.trim().replace(/\s+/g, " ");
    const count = quantity === null ? null : parseQuantity(quantity);
    if (!written) return fail("name");
    if (!isWritableName(written)) return fail("nameFormat");
    if (!render) return fail("image");
    if (quantity !== null && !count) return fail("quantity");
    setBusy(true);
    try {
      const { images, scene, art } = await render();
      const creation = await add(
        { name: written, typeLine, ...(scene ? { scene } : {}) },
        images,
        art,
      );
      if (count) await putInDeck(creation, count);
      else setMessage({ kind: "kept", name: creation.name });
      return true;
    } catch {
      return fail("storage");
    } finally {
      setBusy(false);
    }
  };

  const edit = async ({ id, scene, typeLine }: Creation) => {
    if (!scene) return;
    const art = await readArt(id).catch(() => null);
    setMode("draw");
    setMessage(null);
    setEdited({
      key: `${id} ${Date.now()}`,
      work: { scene, type: cardGroup(typeLine) as CreationType, art },
    });
    top.current?.scrollIntoView();
  };

  const onFileError = (failed: boolean) =>
    setMessage(failed ? { kind: "error", reason: "file" } : null);
  const outcome = (
    <>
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
    </>
  );
  const form = { isBusy, onSave: save, onFileError };

  return (
    <>
      <div ref={top}>
        <SectionHeading title={texts.newCard} />
      </div>
      <fieldset className={styles.choices}>
        <legend className={styles.srOnly}>{texts.newCard}</legend>
        {(["draw", "image"] as const).map((each) => (
          <label key={each}>
            <input
              checked={mode === each}
              name="mode"
              onChange={() => {
                setMode(each);
                setMessage(null);
                setEdited({ key: "draft", work: null });
              }}
              type="radio"
            />
            <ActionIcon action={each === "draw" ? "rename" : "fullArt"} />
            {texts.modes[each]}
          </label>
        ))}
      </fieldset>
      {mode === "draw" ? (
        <SceneForm {...form} initial={edited.work} key={edited.key}>
          {outcome}
        </SceneForm>
      ) : (
        <ImageForm {...form}>{outcome}</ImageForm>
      )}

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
                {creation.scene && (
                  <button
                    aria-label={texts.edit(creation.name)}
                    onClick={() => void edit(creation)}
                    title={texts.edit(creation.name)}
                    type="button"
                  >
                    <ActionIcon action="rename" />
                  </button>
                )}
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
