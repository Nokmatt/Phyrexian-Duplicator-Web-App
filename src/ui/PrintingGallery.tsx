import { type CSSProperties, useDeferredValue, useEffect, useRef, useState } from "react";
import { type GathererOutcome, listAllPrintings } from "../adapters/all-printings.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { getCachedPrintings, setCachedPrintings } from "../app/printings-cache.ts";
import type { Card } from "../domain/card.ts";
import {
  countFilters,
  filterPrintings,
  NO_FILTERS,
  type Printing,
  type PrintingFilters,
} from "../domain/printing.ts";
import { imageSource, SOURCE_NAMES } from "../domain/source.ts";
import { useTexts } from "../i18n/language.ts";
import { useGallerySize } from "./gallery-size.ts";
import { ImageQuality } from "./ImageQuality.tsx";
import { CloseIcon, ResizeIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";
import { PrintingFiltersPanel } from "./PrintingFilters.tsx";
import styles from "./PrintingGallery.module.css";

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

type LoadState = "loading" | "partial" | "complete" | "error";
type GathererState = "idle" | "loading" | GathererOutcome;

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
  const chooseCard = useDeckStore((state) => state.chooseCard);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const { size, toggleMaximized, startResize, startSplit, setSplit } = useGallerySize();
  const isLarge = size.maximized || size.width !== undefined;
  const [printings, setPrintings] = useState<Printing[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [gathererState, setGathererState] = useState<GathererState>("idle");
  const [progress, setProgress] = useState<number | undefined>(undefined);
  const [detail, setDetail] = useState<string | undefined>(undefined);
  // Le tirage entier, pas son identifiant : « Réessayer » repart d'une liste plus courte.
  const [chosen, setChosen] = useState<Printing | null>(null);
  const [shownFace, setShownFace] = useState(faceIndex);
  const [attempt, setAttempt] = useState(0);
  const [gathererAttempt, setGathererAttempt] = useState(0);
  const printingsRef = useRef<Printing[]>([]);

  const selectedId = chosen?.card.id ?? card.id;
  // La carte du deck n'a ni nom d'extension ni définition tant que sa propre édition n'est pas reçue.
  const displayed = chosen ?? printings.find((printing) => printing.card.id === card.id);
  const shownCard = displayed?.card ?? card;
  const shown = shownCard.faces[shownFace] ?? shownCard.faces[0];
  const searching =
    loadState === "loading" || loadState === "partial" || gathererState === "loading";
  const isCurrent = selectedId === card.id;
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

  useEffect(() => {
    const cached = getCachedPrintings(card);
    if (cached) {
      printingsRef.current = cached;
      setPrintings(cached);
      setLoadState("complete");
      setGathererState("idle");
      return;
    }
    const controller = new AbortController();
    const searchingGatherer = gathererAttempt > 0;
    setProgress(undefined);
    setDetail(`${SOURCE_NAMES[searchingGatherer ? "gatherer" : "scryfall"]} · ${card.name}`);
    setGathererState(searchingGatherer ? "loading" : "idle");
    if (!searchingGatherer) setLoadState("loading");
    const applyResult = (result: {
      printings: Printing[];
      scryfallFailed: boolean;
      gatherer: GathererOutcome;
    }) => {
      if (controller.signal.aborted) return;
      printingsRef.current = result.printings;
      setPrintings(result.printings);
      if (!searchingGatherer) setLoadState(result.scryfallFailed ? "error" : "complete");
      setGathererState(result.gatherer);
      // Cache seulement si les deux sources ont fini sans panne : `down` n'est pas gardé.
      if (
        !result.scryfallFailed &&
        result.gatherer !== "down" &&
        !(searchingGatherer && result.gatherer === "no-aide")
      ) {
        setCachedPrintings(card, result.printings);
      }
    };
    void listAllPrintings(card, {
      signal: controller.signal,
      ...(searchingGatherer
        ? { only: "gatherer" as const, basePrintings: printingsRef.current }
        : {}),
      onStep: (step) => {
        if (controller.signal.aborted) return;
        printingsRef.current = step.printings;
        setPrintings(step.printings);
        if (step.source === "gatherer") {
          setGathererState("loading");
          setProgress(step.progress);
          if (step.gatherer) {
            setDetail(
              `${SOURCE_NAMES.gatherer} · ${gallery.langNames[step.gatherer.lang]} · ${texts.searchSteps.page(step.gatherer.page, step.gatherer.pages)} · ${card.name}`,
            );
          }
        } else {
          setProgress(step.progress);
          setLoadState("partial");
        }
      },
    })
      .then(applyResult)
      .catch(() => {
        if (controller.signal.aborted) return;
        if (searchingGatherer) setGathererState("down");
        else setLoadState("error");
      });
    return () => controller.abort();
  }, [card, attempt, gathererAttempt]);

  const close = () => dialogRef.current?.close();

  const applyChoice = () => {
    if (chosen && !isCurrent) chooseCard(line, chosen.card);
  };
  const apply = () => {
    applyChoice();
    close();
  };
  const applyAndNext = () => {
    if (!onNext) return apply();
    applyChoice();
    onNext();
  };

  const status =
    loadState === "loading"
      ? gallery.loading
      : activeFilters > 0
        ? gallery.filtered(visible.length, printings.length, searching)
        : loadState === "partial"
          ? gallery.partial(printings.length)
          : loadState === "complete" && printings.length <= 1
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
        if (!event.repeat) applyAndNext();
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
      <div className={styles.body}>
        <div className={styles.main} ref={mainRef}>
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
        <div className={styles.side}>
          {/* biome-ignore lint/a11y/useSemanticElements: un <hr> ne se déplace pas. */}
          <div
            aria-label={gallery.split}
            aria-orientation="vertical"
            aria-valuenow={Math.round(size.split ?? mainRef.current?.clientWidth ?? 0)}
            className={styles.split}
            onKeyDown={(event) => {
              const step = { ArrowLeft: -32, ArrowRight: 32 }[event.key];
              if (!step || !dialogRef.current || !mainRef.current) return;
              event.preventDefault();
              setSplit(dialogRef.current, mainRef.current.clientWidth + step);
            }}
            onPointerDown={(event) => {
              if (dialogRef.current && mainRef.current)
                startSplit(event, dialogRef.current, mainRef.current.clientWidth);
            }}
            role="separator"
            tabIndex={0}
          />
          <PrintingFiltersPanel
            filters={filters}
            hasGatherer={printings.some(({ source }) => source === "gatherer")}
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
          </div>
          <div className={styles.progress}>
            {searching && (
              <LoadingBar
                detail={detail}
                key={`${attempt}-${gathererAttempt}`}
                label={gallery.loading}
                value={progress}
              />
            )}
          </div>
          {loadState === "error" && (
            <p className={styles.error} role="alert">
              {gallery.error}{" "}
              <button
                onClick={() => {
                  setGathererAttempt(0);
                  setAttempt((value) => value + 1);
                }}
                type="button"
              >
                {gallery.retry}
              </button>
            </p>
          )}
          {gathererState === "down" && (
            <p className={styles.error} role="alert">
              {gallery.gathererError}{" "}
              <button onClick={() => setGathererAttempt((value) => value + 1)} type="button">
                {gallery.retry}
              </button>
            </p>
          )}
          {gathererState === "unknown" && <p className={styles.absent}>{gallery.gathererAbsent}</p>}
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
                    onChange={() => setChosen(printing)}
                    type="radio"
                  />
                </label>
              );
            })}
          </div>
        </div>
      </div>
      <div className={styles.foot}>
        <button className={styles.cancel} onClick={close} type="button">
          {gallery.cancel}
        </button>
        <button data-variant="primary" disabled={isCurrent} onClick={apply} type="button">
          {gallery.apply}
        </button>
        <button onClick={applyAndNext} title="Ctrl + Enter" type="button">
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
