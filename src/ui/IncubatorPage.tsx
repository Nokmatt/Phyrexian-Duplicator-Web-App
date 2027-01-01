import { Link, useRouter } from "@tanstack/react-router";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { type CardNotice, readCardWork } from "../adapters/card-scene.ts";
import { type Arts, importCreations, readArts } from "../adapters/creations.ts";
import { findCards } from "../adapters/scryfall.ts";
import { useCreationsStore, useShownUrl } from "../app/creations-store.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { type RemakeRequest, useWorkshopStore } from "../app/workshop-store.ts";
import { cardGroup } from "../domain/card-type.ts";
import { cardOfCopy } from "../domain/copies.ts";
import {
  type Creation,
  type CreationType,
  creationUrl,
  isWritableName,
  remakeFace,
} from "../domain/creation.ts";
import { parseQuantity } from "../domain/quantity.ts";
import { EMPTY_SCENE, SCENE_LIMITS, type Scene } from "../domain/scene.ts";
import { useTexts } from "../i18n/language.ts";
import { ImageForm } from "./ImageForm.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";
import { RemoveCard } from "./RemoveCard.tsx";
import { SceneForm } from "./SceneForm.tsx";
import { SectionHeading } from "./SectionHeading.tsx";

type Reason =
  | "name"
  | "nameFormat"
  | "image"
  | "quantity"
  | "storage"
  | "file"
  | "card"
  | "unknown"
  | "network";
type Message =
  | { kind: "error"; reason: Reason }
  | { kind: "added"; name: string; quantity: number }
  | { kind: "kept"; name: string; moved?: boolean }
  | null;

/** Range une carte, et l'ajoute au deck si une quantité est donnée. Faux : il reste à corriger. */
export type SaveCard = (card: {
  name: string;
  typeLine: string;
  quantity: string | null;
  /** Absent : il manque une image. */
  render: (() => Promise<{ images: Blob[]; scene?: Scene; back?: Scene; arts?: Arts }>) | null;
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
  const cardInput = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const request = useWorkshopStore((state) => state.request);
  /** La carte du deck se lit chez Scryfall avant d'ouvrir l'éditeur. */
  const [isReading, setReading] = useState(
    () => request !== null && !useWorkshopStore.getState().isOpen,
  );
  const [notice, setNotice] = useState<CardNotice>(null);

  useEffect(() => {
    if (!request || useWorkshopStore.getState().isOpen) return;
    const controller = new AbortController();
    const { signal } = controller;
    const { card, face, name } = request;
    if (!card) {
      const scene = { ...EMPTY_SCENE, name: name.slice(0, SCENE_LIMITS.name) };
      setEdited({
        key: `create ${Date.now()}`,
        work: { scene, type: "creatures", art: null, back: null },
      });
      setReading(false);
      useWorkshopStore.setState({ isOpen: true });
      return;
    }
    setReading(true);
    readCardWork(card, face, { signal })
      .then(({ work, notice }) => {
        if (signal.aborted) return;
        setNotice(notice);
        setEdited({ key: `remake ${card.id} ${Date.now()}`, work });
        setMode("draw");
        setReading(false);
        useWorkshopStore.setState({ isOpen: true });
      })
      // Seul un départ de la page arrête la lecture : il n'y a plus rien à montrer.
      .catch(() => {});
    return () => controller.abort();
  }, [request]);

  /** Oublie la carte du deck : l'éditeur sert de nouveau à une carte libre. */
  const leaveRemake = () => {
    useWorkshopStore.setState({ request: null });
    setNotice(null);
    setReading(false);
    setMessage(null);
    setEdited({ key: `draft ${Date.now()}`, work: null });
  };

  /** Faux si la liste a changé : la ligne porte une autre carte. */
  const putBack = async (creation: Creation, { line, name, copy, face, card }: RemakeRequest) => {
    await loadProject();
    const { entries, chooseCard, chooseCopyCard, replaceMissing } = useDeckStore.getState();
    if (!card) return replaceMissing(line, name, creation);
    const entry = entries.find((each) => each.line.line === line && each.line.name === name);
    if (!entry?.card) return false;
    const count = Math.max(entry.line.quantity, 1);
    const copies = copy === null ? Array.from({ length: count }, (_, index) => index) : [copy];
    const isShared = copy === null && !entry.copyChoices;
    if (isShared) chooseCard(line, remakeFace(entry.card, creation, face));
    else
      for (const index of copies) {
        const card = cardOfCopy(entry, index);
        if (card) chooseCopyCard(line, index, remakeFace(card, creation, face));
      }
    return true;
  };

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
      const { images, scene, back, arts } = await render();
      const creation = await add(
        { name: written, typeLine, ...(scene && { scene }), ...(back && { back }) },
        images,
        arts,
      );
      if (request && quantity !== null) {
        useWorkshopStore.setState({ request: null });
        setNotice(null);
        if (await putBack(creation, request)) void router.navigate({ to: "/" });
        else setMessage({ kind: "kept", name: creation.name, moved: true });
      } else if (count) await putInDeck(creation, count);
      else setMessage({ kind: "kept", name: creation.name });
      return true;
    } catch {
      return fail("storage");
    } finally {
      setBusy(false);
    }
  };

  const edit = async ({ id, scene, back, typeLine }: Creation) => {
    if (!scene) return;
    useWorkshopStore.setState({ request: null });
    setNotice(null);
    const { art = null, backArt = null } = await readArts(id).catch((): Arts => ({}));
    setMode("draw");
    setMessage(null);
    setEdited({
      key: `${id} ${Date.now()}`,
      work: {
        scene,
        type: cardGroup(typeLine) as CreationType,
        art,
        back: back ? { scene: back, art: backArt } : null,
      },
    });
    top.current?.scrollIntoView();
  };

  /** Un fichier exporté depuis l'éditeur : la carte rejoint « Tes cartes » et s'ouvre. */
  const openFile = async (file: File) => {
    try {
      const [id] = await importCreations([(await file.text()).trim()]);
      await load();
      const creation = useCreationsStore.getState().creations?.find((each) => each.id === id);
      if (!creation) return setMessage({ kind: "error", reason: "card" });
      await edit(creation);
      setMessage({ kind: "kept", name: creation.name });
    } catch {
      setMessage({ kind: "error", reason: "storage" });
    }
  };

  const [wanted, setWanted] = useState("");
  const search = useRef<AbortController | null>(null);
  useEffect(() => () => search.current?.abort(), []);

  /** Une carte qui existe, sans passer par un deck : son texte et son illustration servent de départ. */
  const startFrom = async () => {
    const name = wanted.trim();
    if (!name) return;
    search.current?.abort();
    const controller = new AbortController();
    search.current = controller;
    const { signal } = controller;
    setMessage(null);
    setNotice(null);
    setReading(true);
    try {
      const { results } = await findCards([{ name }], { signal });
      const card = results[0]?.card;
      if (!card) return setMessage({ kind: "error", reason: "unknown" });
      const { work, notice } = await readCardWork(card, undefined, { signal });
      setNotice(notice);
      setEdited({ key: `from ${card.id} ${Date.now()}`, work });
      setWanted("");
    } catch {
      if (!signal.aborted) setMessage({ kind: "error", reason: "network" });
    } finally {
      if (!signal.aborted) setReading(false);
    }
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
        {message?.kind === "kept" &&
          (message.moved ? texts.remake.moved : texts.kept(message.name))}
      </p>
    </>
  );
  const form = { isBusy, onSave: save, onFileError };

  return (
    <>
      <div ref={top}>
        <SectionHeading title={texts.newCard} />
      </div>
      {request && (
        <div className={styles.target}>
          <p>{texts.remake[request.card ? "target" : "missing"](request.name)}</p>
          {notice && <p className={styles.hint}>{texts.remake[notice]}</p>}
          <button onClick={leaveRemake} type="button">
            {texts.remake.cancel}
          </button>
        </div>
      )}
      {!request?.card && (
        <div className={styles.modes}>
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
          <button onClick={() => cardInput.current?.click()} type="button">
            <ActionIcon action="import" />
            {texts.open}
          </button>
          <input
            accept="application/json,.json"
            aria-label={texts.open}
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void openFile(file);
            }}
            ref={cardInput}
            type="file"
          />
        </div>
      )}
      {!request && mode === "draw" && (
        <form
          className={`${styles.fields} ${styles.from}`}
          onSubmit={(event) => {
            event.preventDefault();
            void startFrom();
          }}
        >
          <label>
            <span>{texts.from.label}</span>
            <input
              autoComplete="off"
              maxLength={200}
              onChange={(event) => setWanted(event.target.value)}
              placeholder={texts.from.placeholder}
              spellCheck={false}
              value={wanted}
            />
          </label>
          <button disabled={isReading} type="submit">
            <ActionIcon action="open" />
            {texts.from.start}
          </button>
          {notice && <p className={styles.hint}>{texts.remake[notice]}</p>}
        </form>
      )}
      {isReading ? (
        <LoadingBar label={texts.remake.reading} detail={texts.remake.reading} />
      ) : mode === "draw" ? (
        <SceneForm
          {...form}
          initial={edited.work}
          key={edited.key}
          oneFace={Boolean(request?.card)}
          target={request?.name}
        >
          {outcome}
        </SceneForm>
      ) : (
        <ImageForm {...form} target={request?.name}>
          {outcome}
        </ImageForm>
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
