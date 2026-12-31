import { useEffect, useRef, useState } from "react";
import { type GathererOutcome, listAllPrintings } from "../adapters/all-printings.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { getCachedPrintings, setCachedPrintings } from "../app/printings-cache.ts";
import type { Card } from "../domain/card.ts";
import type { Printing } from "../domain/printing.ts";
import { imageSource, SOURCE_NAMES } from "../domain/source.ts";
import { useTexts } from "../i18n/language.ts";
import { ImageQuality } from "./ImageQuality.tsx";
import { CloseIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";
import styles from "./PrintingGallery.module.css";

type Props = { line: number; card: Card; faceIndex: number; onClose: () => void };

type LoadState = "loading" | "partial" | "complete" | "error";
type GathererState = "idle" | "loading" | GathererOutcome;

export function PrintingGallery({ line, card, faceIndex, onClose }: Props) {
  const texts = useTexts().duplicator;
  const gallery = texts.gallery;
  const chooseCard = useDeckStore((state) => state.chooseCard);
  const dialogRef = useRef<HTMLDialogElement>(null);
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

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (!element.open) element.showModal();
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

  const apply = () => {
    if (chosen && !isCurrent) chooseCard(line, chosen.card);
    close();
  };

  const status =
    loadState === "loading"
      ? gallery.loading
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
      onClose={onClose}
      ref={dialogRef}
    >
      <div className={styles.head}>
        <h2 id="gallery-title">{shown?.name ?? card.name}</h2>
        <button aria-label={texts.close} onClick={close} type="button">
          <CloseIcon />
        </button>
      </div>
      <div className={styles.body}>
        <div className={styles.main}>
          {shown && <img alt={shown.name} height={680} src={shown.previewUrl} width={488} />}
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
          <p aria-live="polite" role="status">
            {status}
          </p>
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
          <div aria-label={gallery.thumbnails} className={styles.thumbs} role="radiogroup">
            {printings.map((printing, index) => {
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
        <button onClick={close} type="button">
          {gallery.cancel}
        </button>
        <button data-variant="primary" disabled={isCurrent} onClick={apply} type="button">
          {gallery.apply}
        </button>
      </div>
    </dialog>
  );
}
