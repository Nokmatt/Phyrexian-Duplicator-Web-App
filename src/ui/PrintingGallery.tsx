import { useRouter } from "@tanstack/react-router";
import { type CSSProperties, useDeferredValue, useEffect, useRef, useState } from "react";
import { sitePath } from "../adapters/site-path.ts";
import { useCreationsStore, useShownUrl } from "../app/creations-store.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { isRead, printingsKey } from "../app/printings-queue.ts";
import { printingsQueue, usePrintingsStore } from "../app/printings-store.ts";
import { useWorkshopStore } from "../app/workshop-store.ts";
import type { Card, CardFace } from "../domain/card.ts";
import { cardOfCopy } from "../domain/copies.ts";
import { applyRemade, isCreation, type Remade, remadesOf } from "../domain/creation.ts";
import type { FaceOrigin, OnlyFace } from "../domain/faces.ts";
import { faceOrigin, isDoubleFaced, mixFaces, printedFaces } from "../domain/faces.ts";
import {
  countFilters,
  filterPrintings,
  NO_FILTERS,
  type Printing,
  type PrintingFilters,
} from "../domain/printing.ts";
import { drawRandom } from "../domain/random.ts";
import { imageSource, SOURCE_NAMES } from "../domain/source.ts";
import { useTexts } from "../i18n/language.ts";
import { CopyPicker } from "./CopyPicker.tsx";
import { useGallerySize } from "./gallery-size.ts";
import { ImageQuality } from "./ImageQuality.tsx";
import { CloseIcon, DiceIcon, RemoveCardIcon, ResizeIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";
import { useLowDpi } from "./low-dpi.ts";
import { OwnThumbs } from "./OwnThumbs.tsx";
import { PrintingFiltersPanel } from "./PrintingFilters.tsx";
import styles from "./PrintingGallery.module.css";
import { RemoveCard } from "./RemoveCard.tsx";
import { describeSearch, searchValue } from "./search-text.ts";
import { Toggle } from "./Toggle.tsx";

type Props = {
  line: number;
  card: Card;
  /** Gardés par la page : ils restent en place d'une carte à l'autre. */
  filters: PrintingFilters;
  onFilters: (filters: PrintingFilters) => void;
  onClose: () => void;
  /** Ouvre la carte suivante du deck. Absent sur la dernière. */
  onNext?: (() => void) | undefined;
  /** Revient à la carte d'avant. Absent sur la première. */
  onPrevious?: (() => void) | undefined;
};

const NONE: Printing[] = [];

export function PrintingGallery({
  line,
  card,
  filters,
  onFilters,
  onClose,
  onNext,
  onPrevious,
}: Props) {
  const texts = useTexts().duplicator;
  const shownUrl = useShownUrl();
  const router = useRouter();
  const gallery = texts.gallery;
  const { chooseCard, chooseCopyCard, setOnlyFace, removeCard } = useDeckStore();
  const entry = useDeckStore((state) => state.entries.find((item) => item.line.line === line));
  // À 0 exemplaire, le visuel se choisit encore : la carte peut revenir.
  const quantity = Math.max(entry?.line.quantity ?? 1, 1);
  /** Exemplaire visé ; `null` pour tous. */
  const [copy, setCopy] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const { size, toggleMaximized, startResize, startSplit, setSplit } = useGallerySize();
  const isLarge = size.maximized || size.width !== undefined;
  /** Le tirage entier du dernier choix : « Réessayer » repart d'une liste plus courte. */
  const [picked, setPicked] = useState<Printing | null>(null);
  /** Les visuels d'avant le premier choix fait dans cette fenêtre, pour y revenir. */
  const [before, setBefore] = useState<Card[] | null>(null);
  const [onlyBlurry, setOnlyBlurry] = useState(false);
  const isDouble = isDoubleFaced(card);
  const onlyFace = entry?.onlyFace;
  /** Face regardée, et seule à changer ; `null` pour toute la carte. */
  const [view, setView] = useState<OnlyFace | null>(onlyFace ?? null);
  const [attempt, setAttempt] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const search = usePrintingsStore((state) => state.cards[printingsKey(card)]);
  const printings = search?.printings ?? NONE;

  const copies = Array.from({ length: quantity }, (_, index) => index);
  /** Le visuel de chaque exemplaire. */
  const copyCards = copies.map((index) => (entry && cardOfCopy(entry, index)) ?? card);
  const creations = useCreationsStore((state) => state.creations);
  /** Ses propres visuels : toujours là, quels que soient les filtres des sites. */
  const own = remadesOf(card, creations ?? [], [...copyCards, ...(before ?? [])]).filter(
    ({ face }) => view === null || view === face,
  );
  const isSame = copyCards.every(({ id }) => id === copyCards[0]?.id);
  /** Le tirage visé par la vue : celui de la carte entière, ou de la face regardée. */
  const viewedId = (each: Card) => (view === null ? each.id : faceOrigin(each, view).id);
  /** Le visuel montré en grand : celui du premier exemplaire quand tous sont visés. */
  const current = copyCards[copy ?? 0] ?? card;
  // Tous visés avec des visuels différents : aucun n'est coché, chacun reste donc cliquable.
  const selectedId =
    copy !== null || copyCards.every((each) => viewedId(each) === viewedId(current))
      ? viewedId(current)
      : undefined;
  // La carte du deck n'a ni nom d'extension ni définition tant que sa propre édition n'est pas reçue.
  const shownFaces = current.faces
    .map((face, index) => {
      const origin = faceOrigin(current, index);
      const printing =
        printings.find(({ card: { id } }) => id === origin.id) ??
        (picked?.card.id === origin.id ? picked : undefined);
      return { face, index, origin, printing };
    })
    .filter(({ index }) => view === null || index === view);
  /** Deux faces du même tirage : son nom ne s'écrit qu'une fois. */
  const isOneOrigin = shownFaces.length > 1 && !current.back;
  const searching = !search || !isRead(search);
  const isChanged = before?.some(({ id }, index) => id !== copyCards[index]?.id) ?? false;
  const lowDpi = useLowDpi(
    quantity > 1 ? copyCards.flatMap(({ faces }) => faces.map((face) => face.originalUrl)) : [],
  );
  const lowRes = new Set(
    printings.flatMap((printing) => (printing.highRes === false ? [printing.card.id] : [])),
  );
  /** Signalés flous par Scryfall, ou en jaune sous le seuil de DPI. */
  const blurry = copies.filter((index) => {
    const each = copyCards[index];
    return (
      each &&
      printedFaces(each, onlyFace).some(({ face, index: position }) => {
        const origin = faceOrigin(each, position);
        return origin.lowRes || lowRes.has(origin.id) || lowDpi.has(face.originalUrl);
      })
    );
  });
  /** Sans plus aucun flou, la colonne montre de nouveau tout. */
  const isOnlyBlurry = onlyBlurry && blurry.length > 0;
  /** Avec ce filtre, « Tous » se retire : on ne change jamais un exemplaire caché. */
  const showOnlyBlurry = (only: boolean) => {
    setOnlyBlurry(only);
    const [first] = blurry;
    if (only && first !== undefined && (copy === null || !blurry.includes(copy))) setCopy(first);
  };
  const activeFilters = countFilters(filters);
  // La saisie reste fluide, même avec les 2 000 visuels d'un terrain de base.
  const visible = filterPrintings(printings, useDeferredValue(filters));

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (!element.open) element.showModal();
    closeRef.current?.focus();
    // Un clic sur le fond vise la fenêtre elle-même, jamais son contenu.
    const closeOutside = (event: MouseEvent) => {
      if (event.target === element) element.close();
    };
    element.addEventListener("click", closeOutside);
    return () => {
      element.removeEventListener("click", closeOutside);
      if (element.open) element.close();
    };
  }, []);

  useEffect(() => printingsQueue.request(card), [card]);

  useEffect(() => {
    if (!useCreationsStore.getState().creations) void useCreationsStore.getState().load();
  }, []);

  const retry = () => {
    setAttempt((value) => value + 1);
    printingsQueue.retryCard(card);
  };

  const close = () => dialogRef.current?.close();

  /** Enregistre aussitôt : fermer la fenêtre ne perd rien. */
  const save = (cards: Card[]) => {
    const [first] = cards;
    if (first && cards.every(({ id }) => id === first.id)) return chooseCard(line, first);
    for (const [index, each] of cards.entries()) chooseCopyCard(line, index, each);
  };
  const choose = (cards: Card[]) => {
    if (!before) setBefore(copyCards);
    save(cards);
  };
  /** Regarder une seule face, c'est ne changer qu'elle. */
  const withChoice = (each: Card, chosen: Card) => {
    if (view === null) return chosen;
    return view === 0 ? mixFaces(chosen, each) : mixFaces(each, chosen);
  };
  const pick = (printing: Printing) => {
    setPicked(printing);
    choose(
      copyCards.map((each, index) =>
        copy === null || copy === index ? withChoice(each, printing.card) : each,
      ),
    );
  };
  const pickOwn = (remade: Remade) =>
    choose(
      copyCards.map((each, index) =>
        copy === null || copy === index ? applyRemade(each, remade, view === null) : each,
      ),
    );
  /** Un autre visuel pour l'exemplaire visé, de préférence un que la carte n'utilise pas encore. */
  const pickRandom = () => {
    const used = new Set(copyCards.map(viewedId));
    const [printing] = drawRandom(visible, 1, { avoid: (each) => used.has(each.card.id) });
    if (printing) pick(printing);
  };
  const pickAllRandom = () => {
    const drawn = drawRandom(visible, quantity);
    if (drawn.length > 0) {
      choose(copyCards.map((each, index) => withChoice(each, drawn[index]?.card ?? each)));
    }
  };
  const goNext = onNext ?? close;
  const remake = () => {
    useWorkshopStore.setState({
      isOpen: false,
      request: {
        line,
        name: entry?.line.name ?? "",
        copy,
        face: view ?? onlyFace ?? 0,
        card: current,
      },
    });
    close();
    void router.navigate({ to: "/incubator" });
  };

  const originText = (
    { set, number, lang }: FaceOrigin,
    index: number,
    printing: Printing | undefined,
  ) =>
    isCreation({ set }) ? (
      <p className={styles.meta}>{texts.creation}</p>
    ) : (
      <>
        <p className={styles.meta}>
          {gallery.edition(
            printing?.setName ?? "",
            set,
            number,
            gallery.langNames[lang as "fr" | "en"] ?? lang.toUpperCase(),
          )}{" "}
          · {SOURCE_NAMES[imageSource(current, index)]}
        </p>
        {printing?.highRes === false &&
          // À deux, la place manque : l'explication reste au survol.
          (shownFaces.length > 1 ? (
            <p className={styles.lowRes} title={gallery.lowResHint}>
              {gallery.lowRes}
            </p>
          ) : (
            <p className={styles.lowRes}>
              {gallery.lowRes} : {gallery.lowResHint}
            </p>
          ))}
      </>
    );

  const faceControls = (face: CardFace, index: number) => (
    <>
      <ImageQuality faces={[face]} />
      {isDouble && (
        <Toggle
          checked={onlyFace === undefined || onlyFace === index}
          // Une carte s'imprime toujours par une face au moins.
          disabled={onlyFace === index}
          icon={onlyFace === undefined || onlyFace === index ? "print" : "printOff"}
          label={gallery.faces.print(index + 1)}
          onChange={(checked) => setOnlyFace(line, checked ? undefined : index === 0 ? 1 : 0)}
          title={onlyFace === index ? gallery.faces.atLeastOne : undefined}
        >
          {gallery.faces.printShort}
        </Toggle>
      )}
    </>
  );

  const total = printings.length + own.length;
  const status =
    searching && printings.length === 0
      ? gallery.loading
      : activeFilters > 0
        ? gallery.filtered(visible.length + own.length, total, searching)
        : searching
          ? gallery.partial(total)
          : total <= 1 && search.scryfall.status !== "failed"
            ? gallery.noOther
            : gallery.complete(total);

  return (
    <dialog
      aria-labelledby="gallery-title"
      className={styles.dialog}
      data-size={size.maximized ? "max" : isLarge ? "custom" : undefined}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
        // Sans cela, le bouton qui a le focus agirait aussi.
        event.preventDefault();
        if (!event.repeat) goNext();
      }}
      ref={dialogRef}
      style={
        {
          "--width": size.width && `${size.width}px`,
          "--height": size.height && `${size.height}px`,
          "--split": size.split && `${size.split}px`,
        } as CSSProperties
      }
    >
      <div className={styles.head}>
        <h2 id="gallery-title">
          {shownFaces.map(({ face }) => face.name).join(" // ") || card.name}
        </h2>
        <button
          aria-label={size.maximized ? gallery.shrink : gallery.enlarge}
          className={styles.resizer}
          onClick={toggleMaximized}
          title={size.maximized ? gallery.shrink : gallery.enlarge}
          type="button"
        >
          <ResizeIcon shrink={size.maximized} />
        </button>
        <button aria-label={texts.close} onClick={close} ref={closeRef} type="button">
          <CloseIcon />
        </button>
      </div>
      <div
        className={styles.body}
        data-copies={quantity > 1 || undefined}
        data-pair={shownFaces.length > 1 || undefined}
      >
        <div className={styles.left} ref={leftRef}>
          {quantity > 1 && (
            <CopyPicker
              cards={copyCards}
              onlyFace={onlyFace}
              copy={copy}
              onCopy={setCopy}
              blurry={blurry}
              onlyBlurry={isOnlyBlurry}
              onOnlyBlurry={showOnlyBlurry}
            />
          )}
          <div className={styles.main}>
            {isDouble && (
              <fieldset className={styles.views}>
                <legend className={styles.legend}>{gallery.faces.legend}</legend>
                {([0, 1, null] as const).map((each) => (
                  <button
                    aria-pressed={view === each}
                    key={String(each)}
                    onClick={() => setView(each)}
                    type="button"
                  >
                    {each === null ? gallery.faces.both : gallery.faces.one(each + 1)}
                  </button>
                ))}
              </fieldset>
            )}
            <div className={styles.faces}>
              {shownFaces.map(({ face, index, origin, printing }) => (
                <div
                  className={styles.face}
                  data-skipped={(onlyFace !== undefined && onlyFace !== index) || undefined}
                  key={index}
                >
                  <div className={styles.stage}>
                    {/* En grand, l'image d'origine arrive par-dessus l'aperçu déjà affiché. */}
                    <img
                      alt={face.name}
                      height={680}
                      src={shownUrl(isLarge ? face.originalUrl : face.previewUrl)}
                      style={
                        isLarge
                          ? { backgroundImage: `url("${shownUrl(face.previewUrl)}")` }
                          : undefined
                      }
                      width={488}
                    />
                  </div>
                  {!isOneOrigin && <div>{originText(origin, index, printing)}</div>}
                  {!isOneOrigin && faceControls(face, index)}
                </div>
              ))}
            </div>
            {isOneOrigin && (
              <>
                <div>{originText(faceOrigin(current, 0), 0, shownFaces[0]?.printing)}</div>
                <div className={styles.faces}>
                  {shownFaces.map(({ face, index }) => (
                    <div className={styles.face} key={index}>
                      {faceControls(face, index)}
                    </div>
                  ))}
                </div>
              </>
            )}
            {view !== null && isDouble && <p className={styles.hint}>{gallery.faces.hint}</p>}
          </div>
        </div>
        <div className={styles.side}>
          {/* biome-ignore lint/a11y/useSemanticElements: un <hr> ne se déplace pas. */}
          <div
            aria-label={gallery.split}
            aria-orientation="vertical"
            aria-valuenow={Math.round(size.split ?? leftRef.current?.clientWidth ?? 0)}
            className={styles.split}
            onKeyDown={(event) => {
              const step = { ArrowLeft: -32, ArrowRight: 32 }[event.key];
              if (!step || !dialogRef.current || !leftRef.current) return;
              event.preventDefault();
              setSplit(dialogRef.current, leftRef.current.clientWidth + step);
            }}
            onPointerDown={(event) => {
              if (dialogRef.current && leftRef.current)
                startSplit(event, dialogRef.current, leftRef.current.clientWidth);
            }}
            role="separator"
            tabIndex={0}
          />
          <PrintingFiltersPanel
            filters={filters}
            printings={printings}
            name={card.name}
            onFilters={onFilters}
          />
          <div className={styles.count}>
            <p aria-live="polite" role="status">
              {status}
            </p>
            {activeFilters > 0 && (
              <button onClick={() => onFilters(NO_FILTERS)} type="button">
                {gallery.filters.clear}
              </button>
            )}
            <span className={styles.random}>
              {(copy !== null || quantity === 1) && (
                <button
                  disabled={visible.length === 0}
                  onClick={pickRandom}
                  title={gallery.random.hint}
                  type="button"
                >
                  <DiceIcon />
                  {gallery.random.one}
                </button>
              )}
              {quantity > 1 && !isOnlyBlurry && (
                <button
                  disabled={visible.length === 0}
                  onClick={pickAllRandom}
                  title={gallery.random.allHint}
                  type="button"
                >
                  <DiceIcon />
                  {gallery.random.all}
                </button>
              )}
            </span>
          </div>
          {search?.scryfall.status === "failed" && (
            <p className={styles.error} role="alert">
              {gallery.error}{" "}
              <button onClick={retry} type="button">
                {gallery.retry}
              </button>
            </p>
          )}
          {search?.gatherer.status === "failed" && (
            <p className={styles.error} role="alert">
              {gallery.gathererError}{" "}
              <button onClick={retry} type="button">
                {gallery.retry}
              </button>
            </p>
          )}
          {search?.gatherer.status === "unknown" && (
            <p className={styles.absent}>{gallery.gathererAbsent}</p>
          )}
          {!searching && printings.length > 0 && visible.length === 0 && (
            <p className={styles.absent}>{gallery.filters.none}</p>
          )}
          <div aria-label={gallery.thumbnails} className={styles.thumbs} role="radiogroup">
            <OwnThumbs
              isChosen={({ creation, face }) =>
                (copy === null ? copyCards : [current]).every(
                  (each) => faceOrigin(each, face).id === creation.id,
                )
              }
              onPick={pickOwn}
              remades={own}
              shownUrl={shownUrl}
            />
            {visible.map((printing, index) => {
              const face = printing.card.faces[view ?? 0];
              if (!face) return null;
              return (
                <label className={styles.thumb} key={printing.card.id}>
                  <img alt="" height={680} loading="lazy" src={face.previewUrl} width={488} />
                  <span className={styles.origin}>
                    <span id={`origin-${index}`}>
                      {SOURCE_NAMES[imageSource(printing.card)]} ·{" "}
                      {printing.card.lang.toUpperCase()}
                    </span>
                    {printing.highRes === false && (
                      <span className={styles.lowRes} title={gallery.lowResHint}>
                        {gallery.lowRes}
                      </span>
                    )}
                  </span>
                  <ImageQuality
                    faces={view === null ? printing.card.faces : [face]}
                    id={`quality-${index}`}
                  />
                  <input
                    aria-describedby={`origin-${index} quality-${index}`}
                    aria-label={gallery.edition(
                      printing.setName,
                      printing.card.set,
                      printing.card.number,
                      gallery.langNames[printing.card.lang as "fr" | "en"] ??
                        printing.card.lang.toUpperCase(),
                    )}
                    checked={printing.card.id === selectedId}
                    className={styles.srOnly}
                    name="printing"
                    onChange={() => pick(printing)}
                    type="radio"
                  />
                </label>
              );
            })}
          </div>
          {/* Sous les visuels : la fin de la recherche ne les décale pas. */}
          {searching && (
            <div className={styles.progress}>
              <LoadingBar
                detail={search ? describeSearch(search, texts) : undefined}
                key={attempt}
                label={gallery.loading}
                value={search ? searchValue(search) : undefined}
              />
            </div>
          )}
        </div>
      </div>
      <div className={styles.foot}>
        {isChanged && (
          <button onClick={() => before && save(before)} type="button">
            {gallery.undo}
          </button>
        )}
        {copy !== null && (
          <button
            disabled={isSame}
            onClick={() => choose(copyCards.map(() => current))}
            type="button"
          >
            {gallery.copies.applyAll}
          </button>
        )}
        <button data-variant="primary" onClick={goNext} title="Ctrl + Enter" type="button">
          {gallery.applyNext}
        </button>
        {onPrevious && (
          <button
            aria-label={gallery.previous}
            className={styles.previous}
            onClick={onPrevious}
            title={gallery.previous}
            type="button"
          >
            <span aria-hidden="true">‹</span>
          </button>
        )}
        <button className={styles.remake} onClick={remake} title={gallery.remakeHint} type="button">
          <img alt="" height={18} src={sitePath("logos/incubator.webp")} width={18} />
          {gallery.remake}
        </button>
        <button
          aria-label={texts.remove(card.name)}
          aria-haspopup="dialog"
          className={styles.remove}
          onClick={() => setConfirming(true)}
          title={texts.remove(card.name)}
          type="button"
        >
          <RemoveCardIcon />
        </button>
      </div>
      {/* À la souris seulement : au clavier, le bouton de l'en-tête agrandit. */}
      <div
        aria-hidden="true"
        className={styles.corner}
        onPointerDown={(event) => {
          if (dialogRef.current) startResize(event, dialogRef.current);
        }}
      />
      {confirming && (
        <RemoveCard
          name={card.name}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            // La fenêtre d'abord : tant qu'elle est ouverte, la page ne peut pas recevoir le focus.
            close();
            removeCard(line);
          }}
        />
      )}
    </dialog>
  );
}
