import { Link, useRouter } from "@tanstack/react-router";
import { type ComponentProps, useCallback, useEffect, useRef, useState } from "react";
import { findByName, recogniseCard } from "../adapters/card-photo.ts";
import { type CardNotice, readCardWork } from "../adapters/card-scene.ts";
import { type NamedCard, searchCards } from "../adapters/card-search.ts";
import { type Arts, importCreations, readArts } from "../adapters/creations.ts";
import { useCreationsStore, useShownUrl } from "../app/creations-store.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { type RemakeRequest, useWorkshopStore } from "../app/workshop-store.ts";
import type { Card } from "../domain/card.ts";
import { cardGroup } from "../domain/card-type.ts";
import { isSameName } from "../domain/closest-name.ts";
import { cardOfCopy } from "../domain/copies.ts";
import {
  applyRemade,
  type Creation,
  type CreationType,
  isCreation,
  isInvented,
  isWritableName,
} from "../domain/creation.ts";
import { faceOrigin } from "../domain/faces.ts";
import { parseQuantity } from "../domain/quantity.ts";
import { EMPTY_SCENE, SCENE_LIMITS, type Scene } from "../domain/scene.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { CardSearch } from "./CardSearch.tsx";
import { ImageForm } from "./ImageForm.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";
import { MyCards } from "./MyCards.tsx";
import type { Place, Target } from "./SaveBar.tsx";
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
  | "several"
  | "photo"
  | "network";
type Message =
  | { kind: "error"; reason: Reason }
  | { kind: "added"; name: string; quantity: number }
  | { kind: "kept"; name: string; moved?: boolean }
  | null;

/** Range une carte, et la met dans le deck si c'est demandé. Faux : il reste à corriger. */
export type SaveCard = (card: {
  name: string;
  typeLine: string;
  place: Place;
  /** Absent : il manque une image. */
  render: (() => Promise<{ images: Blob[]; scene?: Scene; back?: Scene; arts?: Arts }>) | null;
}) => Promise<boolean>;

export function IncubatorPage() {
  const texts = useIncubatorTexts();
  const { creations, unavailable, load, add, remove } = useCreationsStore();
  const { loadProject, addCreation, entries } = useDeckStore();
  const shownUrl = useShownUrl();
  const [mode, setMode] = useState<"draw" | "image">("draw");
  const [message, setMessage] = useState<Message>(null);
  const [isBusy, setBusy] = useState(false);
  /** Une création reprise remplace l'éditeur ouvert. */
  const [edited, setEdited] = useState<{
    key: string;
    work: ComponentProps<typeof SceneForm>["initial"];
    /** La carte qui existe, dont celle-ci est un nouveau visuel. */
    of?: Creation["of"];
    source?: Card;
  }>({ key: "draft", work: null });
  const top = useRef<HTMLDivElement>(null);
  const cardInput = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const request = useWorkshopStore((state) => state.request);
  /** La carte du deck se lit chez Scryfall avant d'ouvrir l'éditeur. */
  const [isReading, setReading] = useState(
    () => request !== null && !useWorkshopStore.getState().isOpen,
  );
  /** Ce qui se passe pendant l'attente. */
  const [step, setStep] = useState<"reading" | "naming" | "comparing" | "translating">("reading");
  /** La part déjà comparée ou traduite. */
  const [found, setFound] = useState(0);
  const showTranslation = useCallback((progress: number) => {
    setStep("translating");
    setFound(progress);
  }, []);
  const [notice, setNotice] = useState<CardNotice | "noMatch">(null);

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
    /** Un visuel fait ici se rouvre tel qu'il est, calques compris. */
    const readOwn = async () => {
      const { id, set } = faceOrigin(card, face);
      if (!isCreation({ set })) return null;
      await useCreationsStore.getState().load();
      const own = useCreationsStore.getState().creations?.find((each) => each.id === id);
      const isVerso = face === 1 && own?.back !== undefined;
      const scene = isVerso ? own?.back : own?.scene;
      if (!own || !scene) return null;
      const { art = null, backArt = null } = await readArts(id).catch((): Arts => ({}));
      const type = cardGroup(own.typeLine) as CreationType;
      return { work: { scene, type, art: isVerso ? backArt : art, back: null }, notice: null };
    };
    readOwn()
      .then((own) => own ?? readCardWork(card, face, { signal, onTranslate: showTranslation }))
      .then(({ work, notice }) => {
        if (signal.aborted) return;
        setNotice(notice);
        setEdited({ key: `remake ${card.id} ${Date.now()}`, work });
        setMode("draw");
        setReading(false);
        setStep("reading");
        useWorkshopStore.setState({ isOpen: true });
      })
      // Seul un départ de la page arrête la lecture : il n'y a plus rien à montrer.
      .catch(() => {});
    return () => controller.abort();
  }, [request]);

  /** Ce qui s'écrit ensuite n'est plus un visuel de la carte reprise. */
  const forget = () => setEdited(({ key, work }) => ({ key, work }));

  /** Oublie la carte du deck : l'éditeur sert de nouveau à une carte libre. */
  const leaveRemake = () => {
    useWorkshopStore.setState({ request: null });
    setNotice(null);
    setReading(false);
    setMessage(null);
    setEdited({ key: `draft ${Date.now()}`, work: null });
  };

  /** Faux si la liste a changé : la ligne porte une autre carte. */
  const putBack = async (
    creation: Creation,
    { line, name, copy, face, card }: RemakeRequest,
    isAll: boolean,
  ) => {
    await loadProject();
    const { entries, chooseCard, chooseCopyCard, replaceMissing } = useDeckStore.getState();
    if (!card) return replaceMissing(line, name, creation);
    const entry = entries.find((each) => each.line.line === line && each.line.name === name);
    if (!entry?.card) return false;
    const count = Math.max(entry.line.quantity, 1);
    const every = Array.from({ length: count }, (_, index) => index);
    const copies = copy !== null ? [copy] : isAll ? every : every.slice(-1);
    const isShared = copies.length === count && !entry.copyChoices;
    // Le verso dessiné avec le recto vient aussi.
    const isWhole = request === null;
    if (isShared) chooseCard(line, applyRemade(entry.card, { creation, face }, isWhole));
    else
      for (const index of copies) {
        const card = cardOfCopy(entry, index);
        if (card) chooseCopyCard(line, index, applyRemade(card, { creation, face }, isWhole));
      }
    return true;
  };

  useEffect(() => {
    void load();
    // Le deck en cours dit si cette carte y est déjà.
    void loadProject();
  }, [load, loadProject]);

  /** La carte du deck que celle-ci refait : même carte, ou même nom. */
  const twinOf = (name: string): RemakeRequest | null => {
    const entry = entries.find(
      ({ card }) =>
        card &&
        !isInvented(card) &&
        (edited.of ? card.oracleId === edited.of.oracleId : isSameName(card.name, name)),
    );
    if (!entry?.card) return null;
    const { line, card } = entry;
    return { line: line.line, name: line.name, copy: null, face: edited.of?.face ?? 0, card };
  };
  const targetOf = (name: string): Target => {
    const target = request ?? twinOf(name);
    if (!target) return null;
    if (!target.card) return "missing";
    const { line, copy } = target;
    const entry = entries.find((each) => each.line.line === line);
    return copy === null ? (entry?.line.quantity ?? 1) : 1;
  };

  const putInDeck = async (creation: Creation, count: number) => {
    // Après un rechargement, le deck en cours est encore dans le stockage.
    await loadProject();
    // La préparation continue pendant que la personne reste ici.
    void addCreation(creation, count);
    setMessage({ kind: "added", name: creation.name, quantity: count });
  };

  const save: SaveCard = async ({ name, typeLine, place, render }) => {
    if (isBusy) return false;
    const fail = (reason: Reason) => {
      setMessage({ kind: "error", reason });
      return false;
    };
    const written = name.trim().replace(/\s+/g, " ");
    const count = place.kind === "add" ? parseQuantity(place.quantity) : null;
    if (!written) return fail("name");
    if (!isWritableName(written)) return fail("nameFormat");
    if (!render) return fail("image");
    if (place.kind === "add" && !count) return fail("quantity");
    setBusy(true);
    try {
      const { images, scene, back, arts } = await render();
      const oracleId = request?.card?.oracleId;
      const of = oracleId ? { oracleId, face: request.face } : edited.of;
      const creation = await add(
        {
          name: written,
          typeLine,
          ...(scene && { scene }),
          ...(back && { back }),
          ...(of && { of }),
        },
        images,
        arts,
      );
      // La carte suivante repart de rien.
      forget();
      const target = place.kind === "replace" ? (request ?? twinOf(written)) : null;
      if (target) {
        useWorkshopStore.setState({ request: null });
        setNotice(null);
        if (await putBack(creation, target, place.kind !== "replace" || place.isAll))
          void router.navigate({ to: "/" });
        else setMessage({ kind: "kept", name: creation.name, moved: true });
      } else if (count) {
        if (request) useWorkshopStore.setState({ request: null });
        setNotice(null);
        await putInDeck(creation, count);
      } else setMessage({ kind: "kept", name: creation.name });
      return true;
    } catch {
      return fail("storage");
    } finally {
      setBusy(false);
    }
  };

  const edit = async ({ id, scene, back, typeLine, of }: Creation) => {
    if (!scene) return;
    useWorkshopStore.setState({ request: null });
    setNotice(null);
    const { art = null, backArt = null } = await readArts(id).catch((): Arts => ({}));
    setMode("draw");
    setMessage(null);
    setEdited({
      key: `${id} ${Date.now()}`,
      of,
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
  /** Aucune carte ne porte ce nom : celles qui y ressemblent. */
  const [proposed, setProposed] = useState<readonly NamedCard[]>([]);
  const [isEnglish, setEnglish] = useState(false);
  const [languageSlot, setLanguageSlot] = useState<HTMLElement | null>(null);
  /** L'image d'une carte dont le nom manque encore. */
  const [photo, setPhoto] = useState<File | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const search = useRef<AbortController | null>(null);
  useEffect(() => () => search.current?.abort(), []);

  /** La carte qui porte ce nom, à un tiret ou une majuscule près. Sinon, celles qui y ressemblent. */
  const findWritten = async (name: string, signal: AbortSignal) => {
    const exact = await findByName(name, { signal });
    if (exact) return exact;
    const close = await searchCards(name, { signal, isDeep: true });
    const same = close.find(({ names }) => names.some((each) => isSameName(each, name)));
    const only = same ?? (close.length === 1 ? close[0] : undefined);
    if (only) return findByName(only.card.name, { signal });
    setProposed(close);
    return close.length > 0 ? "several" : null;
  };

  /** Une carte qui existe, sans passer par un deck : son texte et son illustration servent de départ. */
  const startFrom = async (names: string[], image: File | null) => {
    if (names.length === 0 && !image) return;
    search.current?.abort();
    const controller = new AbortController();
    search.current = controller;
    const { signal } = controller;
    setMessage(null);
    setNotice(null);
    setProposed([]);
    setReading(true);
    try {
      const onStep = (next: typeof step, progress: number) => {
        setStep(next);
        setFound(progress);
      };
      // L'image dit de quelle carte et de quelle édition il s'agit : son cadre et son illustration.
      const match = image
        ? await recogniseCard(image, names, { signal, onStep })
        : await findWritten(names[0] ?? "", signal);
      if (match === "several") return setMessage({ kind: "error", reason: match });
      if (!match) {
        setPhoto(image);
        return setMessage({ kind: "error", reason: image ? "photo" : "unknown" });
      }
      setStep("reading");
      const { card, isSure } = match;
      const { work, notice } = await readCardWork(card, undefined, {
        signal,
        isEnglish,
        onTranslate: showTranslation,
      });
      setNotice(isSure ? notice : "noMatch");
      const of = card.oracleId ? { oracleId: card.oracleId, face: 0 as const } : undefined;
      setEdited({ key: `from ${card.id} ${Date.now()}`, work, of, source: card });
      setWanted("");
      setPhoto(null);
    } catch {
      if (!signal.aborted) setMessage({ kind: "error", reason: "network" });
    } finally {
      if (!signal.aborted) setReading(false);
      setStep("reading");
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
  const form = { isBusy, onSave: save, onFileError, targetOf };
  const steps = {
    reading: texts.remake.reading,
    naming: texts.from.naming,
    comparing: texts.from.comparing,
    translating: texts.source.translating,
  };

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
            const name = wanted.trim();
            void startFrom(name ? [name] : [], photo);
          }}
        >
          <CardSearch
            onChange={setWanted}
            onChoose={({ card, name }) => {
              setWanted(name);
              void startFrom([card.name], photo);
            }}
            proposed={proposed}
            value={wanted}
          />
          <button disabled={isReading} type="submit">
            <ActionIcon action="search" />
            {texts.from.start}
          </button>
          <div className={`${styles.language} ${styles.actions}`}>
            <button disabled={isReading} onClick={() => photoInput.current?.click()} type="button">
              <ActionIcon action="fullArt" />
              {texts.from.photo}
            </button>
            <input
              accept="image/png,image/jpeg,image/webp"
              aria-label={texts.from.photo}
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setPhoto(file);
                // « Sol Ring (C21).jpg » : le nom du fichier est souvent celui de la carte.
                const name = file.name
                  .replace(/\.[^.]+$/, "")
                  .replace(/[_+]/g, " ")
                  .replace(/[([].*$/, "")
                  .trim();
                void startFrom(wanted.trim() ? [wanted.trim(), name] : [name], file);
              }}
              ref={photoInput}
              type="file"
            />
          </div>
          {notice && <p className={styles.hint}>{texts.remake[notice]}</p>}
        </form>
      )}
      {/* Les langues du texte : l'éditeur les pose ici, car elles récrivent sa carte. */}
      {mode === "draw" && <div className={styles.languages} ref={setLanguageSlot} />}
      {isReading ? (
        <LoadingBar
          detail={steps[step]}
          label={steps[step]}
          value={step === "reading" ? undefined : found || undefined}
        />
      ) : mode === "draw" ? (
        <SceneForm
          {...form}
          initial={edited.work}
          isEnglish={isEnglish}
          key={edited.key}
          languageSlot={languageSlot}
          onEmpty={forget}
          onEnglish={setEnglish}
          source={request?.card ?? edited.source ?? null}
          sourceFace={request?.face ?? 0}
          oneFace={Boolean(request?.card)}
        >
          {outcome}
        </SceneForm>
      ) : (
        <ImageForm {...form} target={request?.name}>
          {outcome}
        </ImageForm>
      )}

      <MyCards
        creations={creations}
        onAdd={(creation) => void putInDeck(creation, 1)}
        onEdit={(creation) => void edit(creation)}
        onRemove={(id) => void remove(id)}
        shownUrl={shownUrl}
        unavailable={unavailable}
      />
    </>
  );
}
