import { type CSSProperties, useDeferredValue, useEffect, useRef, useState } from "react";
import { useDeckStore } from "../app/deck-store.ts";
import { isRead, printingsKey } from "../app/printings-queue.ts";
import { printingsQueue, usePrintingsStore } from "../app/printings-store.ts";
import type { Card } from "../domain/card.ts";
import { cardOfCopy } from "../domain/copies.ts";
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
import { CloseIcon, DiceIcon, ResizeIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";
import { useLowDpi } from "./low-dpi.ts";
import { PrintingFiltersPanel } from "./PrintingFilters.tsx";
import styles from "./PrintingGallery.module.css";
import { describeSearch, searchValue } from "./search-text.ts";

type Props = {
  line: number;
  card: Card;
  faceIndex: number;
  /** Gardés par la page : ils restent en place d'une carte à l'autre. */
  filters: PrintingFilters;
  onFilters: (filters: PrintingFilters) => void;
  onClose: () => void;
  /** Ouvre la carte suivante du deck. Absent sur la dernière. */
  onNext?: (() => void) | undefined;
};

const NONE: Printing[] = [];

export function PrintingGallery({
  line,
  card,
  faceIndex,
  filters,
  onFilters,
  onClose,
  onNext,
}: Props) {
  const texts = useTexts().duplicator;
  const gallery = texts.gallery;
  const { chooseCard, chooseCopyCard } = useDeckStore();
  const entry = useDeckStore((state) => state.entries.find((item) => item.line.line === line));
  const quantity = entry?.line.quantity ?? 1;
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
  const [shownFace, setShownFace] = useState(faceIndex);
  const [attempt, setAttempt] = useState(0);
  const search = usePrintingsStore((state) => state.cards[printingsKey(card)]);
  const printings = search?.printings ?? NONE;

  const copies = Array.from({ length: quantity }, (_, index) => index);
  /** Le visuel de chaque exemplaire. */
  const copyCards = copies.map((index) => (entry && cardOfCopy(entry, index)) ?? card);
  const isSame = copyCards.every(({ id }) => id === copyCards[0]?.id);
  /** Le visuel montré en grand : celui du premier exemplaire quand tous sont visés. */
  const current = copyCards[copy ?? 0] ?? card;
  // Tous visés avec des visuels différents : aucun n'est coché, chacun reste donc cliquable.
  const selectedId = copy !== null || isSame ? current.id : undefined;
  // La carte du deck n'a ni nom d'extension ni définition tant que sa propre édition n'est pas reçue.
  const displayed =
    printings.find((printing) => printing.card.id === current.id) ??
    (picked?.card.id === current.id ? picked : undefined);
  const shownCard = displayed?.card ?? current;
  const shown = shownCard.faces[shownFace] ?? shownCard.faces[0];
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
      (each.lowRes ||
        lowRes.has(each.id) ||
        each.faces.some((face) => lowDpi.has(face.originalUrl)))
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
  const pick = (printing: Printing) => {
    setPicked(printing);
    choose(
      copyCards.map((each, index) => (copy === null || copy === index ? printing.card : each)),
    );
  };
  /** Un autre visuel pour l'exemplaire visé, de préférence un que la carte n'utilise pas encore. */
  const pickRandom = () => {
    const used = new Set(copyCards.map(({ id }) => id));
    const [printing] = drawRandom(visible, 1, { avoid: (each) => used.has(each.card.id) });
    if (printing) pick(printing);
  };
  const pickAllRandom = () => {
    const drawn = drawRandom(visible, quantity);
    if (drawn.length > 0) choose(drawn.map((printing) => printing.card));
  };
  const goNext = onNext ?? close;

  const status =
    searching && printings.length === 0
      ? gallery.loading
      : activeFilters > 0
        ? gallery.filtered(visible.length, printings.length, searching)
        : searching
          ? gallery.partial(printings.length)
          : printings.length <= 1 && search.scryfall.status !== "failed"
            ? gallery.noOther
            : gallery.complete(printings.length);

  const languageName =
    gallery.langNames[shownCard.lang as "fr" | "en"] ?? shownCard.lang.toUpperCase();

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
        <h2 id="gallery-title">{shown?.name ?? card.name}</h2>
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
      <div className={styles.body} data-copies={quantity > 1 || undefined}>
        <div className={styles.left} ref={leftRef}>
          {quantity > 1 && (
            <CopyPicker
              cards={copyCards}
              copy={copy}
              onCopy={setCopy}
              blurry={blurry}
              onlyBlurry={isOnlyBlurry}
              onOnlyBlurry={showOnlyBlurry}
            />
          )}
          <div className={styles.main}>
            {shown && (
              <div className={styles.stage}>
                {/* En grand, l'image d'origine arrive par-dessus l'aperçu déjà affiché. */}
                <img
                  alt={shown.name}
                  height={680}
                  src={isLarge ? shown.originalUrl : shown.previewUrl}
                  style={isLarge ? { backgroundImage: `url("${shown.previewUrl}")` } : undefined}
                  width={488}
                />
              </div>
            )}
            <p className={styles.meta}>
              {gallery.edition(
                displayed?.setName ?? "",
                shownCard.set,
                shownCard.number,
                languageName,
              )}{" "}
              · {SOURCE_NAMES[imageSource(shownCard)]}
            </p>
            {shown && <ImageQuality faces={[shown]} />}
            {displayed?.highRes === false && (
              <p className={styles.lowRes}>
                {gallery.lowRes} : {gallery.lowResHint}
              </p>
            )}
            {shownCard.faces.length > 1 && (
              <button
                onClick={() => setShownFace((index) => (index + 1) % shownCard.faces.length)}
                type="button"
              >
                {gallery.otherFace}
              </button>
            )}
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
          <div className={styles.progress}>
            {searching && (
              <LoadingBar
                detail={search ? describeSearch(search, texts) : undefined}
                key={attempt}
                label={gallery.loading}
                value={search ? searchValue(search) : undefined}
              />
            )}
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
            {visible.map((printing, index) => {
              const face = printing.card.faces[0];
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
                  <ImageQuality faces={printing.card.faces} id={`quality-${index}`} />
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
      </div>
      {/* À la souris seulement : au clavier, le bouton de l'en-tête agrandit. */}
      <div
        aria-hidden="true"
        className={styles.corner}
        onPointerDown={(event) => {
          if (dialogRef.current) startResize(event, dialogRef.current);
        }}
      />
    </dialog>
  );
}
