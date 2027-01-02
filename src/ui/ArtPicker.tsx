import { useDeferredValue, useEffect, useRef, useState } from "react";
import { bestArt, listCardArts, mtgPicsPage, readArtImage } from "../adapters/card-arts.ts";
import { type CardArt, searchArts } from "../domain/card-art.ts";
import type { OnlyFace } from "../domain/faces.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./ArtPicker.module.css";
import { CloseIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";

type Props = {
  /** Le nom anglais de la carte. */
  name: string;
  oracleId?: string | undefined;
  face?: OnlyFace;
  /** L'image choisie, déjà reçue, et son artiste. La fenêtre se ferme ensuite. */
  onChoose: (art: Blob, artist: string) => void;
  onClose: () => void;
};

/** En dessous, tout se voit d'un coup d'œil : chercher ne ferait que gêner. */
const SEARCH_FROM = 9;

/** Toutes les illustrations officielles d'une carte, toutes éditions réunies. */
export function ArtPicker({ name, oracleId, face = 0, onChoose, onClose }: Props) {
  const texts = useIncubatorTexts().arts;
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef<HTMLButtonElement>(null);
  const [arts, setArts] = useState<CardArt[]>([]);
  /** De 0 à 1 ; « failed » : Scryfall n'a pas répondu. */
  const [progress, setProgress] = useState<number | "failed">(0);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  /** L'illustration en train d'arriver, ou celle qui n'est pas venue. */
  const [wanted, setWanted] = useState<{ id: string; isLost: boolean } | null>(null);
  const reading = useRef<AbortController | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    closing.current?.focus();
    return () => {
      reading.current?.abort();
      if (element?.open) element.close();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setProgress(0);
    listCardArts({ name, oracleId }, face, {
      signal,
      onPage: (found, done) => {
        if (signal.aborted) return;
        setArts(found);
        setProgress(done);
      },
    })
      .then((found) => {
        if (signal.aborted) return;
        setArts(found);
        setProgress(1);
      })
      .catch(() => {
        if (!signal.aborted) setProgress("failed");
      });
    return () => controller.abort();
  }, [name, oracleId, face, attempt]);

  const [comparison, setComparison] = useState<{ id: string; result: string; image: Blob } | null>(
    null,
  );
  const pick = async (art: CardArt, files?: File[]) => {
    setComparison(null);
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    const { signal } = controller;
    setWanted({ id: art.id, isLost: false });
    try {
      const image = await readArtImage(art, { signal }).catch((error) => {
        if (files) return null;
        throw error;
      });
      if (files) {
        const best = await bestArt(image ? [image, ...files] : files, signal);
        if (signal.aborted) return;
        setComparison({
          id: art.id,
          image: best.image,
          result: texts.best(
            best.image === image ? "Scryfall" : texts.local,
            best.width,
            best.height,
          ),
        });
        setWanted(null);
        return;
      }
      if (!image) throw new Error("Image");
      if (signal.aborted) return;
      onChoose(image, art.artist);
      dialog.current?.close();
    } catch {
      if (!signal.aborted) setWanted({ id: art.id, isLost: true });
    }
  };

  const canSearch = arts.length >= SEARCH_FROM || arts.some((a) => (a.editions?.length ?? 0) > 1);
  const shown = searchArts(arts, useDeferredValue(canSearch ? query : ""));
  const isReading = typeof progress === "number" && progress < 1;
  return (
    <dialog
      aria-labelledby="arts-title"
      className={styles.dialog}
      onClick={(event) => {
        // Un clic sur le fond vise la fenêtre elle-même, jamais son contenu.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onClose={onClose}
      onKeyDown={(event) => event.stopPropagation()}
      ref={dialog}
    >
      <div className={styles.panel}>
        <div className={styles.head}>
          <h2 id="arts-title">{texts.title(name.split(" // ")[face] ?? name)}</h2>
          <button
            aria-label={texts.close}
            onClick={() => dialog.current?.close()}
            ref={closing}
            type="button"
          >
            <CloseIcon />
          </button>
        </div>
        <div className={styles.bar}>
          <p role="status">
            {isReading
              ? texts.loading
              : progress !== "failed" &&
                (arts.length ? `${texts.count(shown.length)} · Scryfall` : texts.none)}
          </p>
          {canSearch && (
            <input
              aria-label={texts.search}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={texts.search}
              type="search"
              value={query}
            />
          )}
        </div>
        <div className={styles.bar}>
          <a
            target="_blank"
            rel="noreferrer"
            href={`https://www.artofmtg.com/?s=${encodeURIComponent(name.split(" // ")[face] ?? name)}`}
          >
            Art of MTG ↗
          </a>
          <a target="_blank" rel="noreferrer" href="https://www.mtgpics.com/">
            MTGPics ↗
          </a>
        </div>
        {isReading && <LoadingBar label={texts.loading} value={progress || undefined} />}
        {progress === "failed" && (
          <p className={styles.error} role="alert">
            {texts.failed}{" "}
            <button onClick={() => setAttempt((value) => value + 1)} type="button">
              {texts.retry}
            </button>
          </p>
        )}
        {wanted && !wanted.isLost && <LoadingBar label={texts.loading} detail={name} />}
        {wanted?.isLost && (
          <p className={styles.error} role="alert">
            {texts.lost}
          </p>
        )}
        <ul className={styles.arts}>
          {shown.map((art) => (
            <li key={art.id}>
              <button
                aria-busy={wanted?.id === art.id && !wanted.isLost}
                onClick={() => void pick(art)}
                type="button"
              >
                <img alt="" data-preview height={457} loading="lazy" src={art.url} width={626} />
                <span>{art.artist || texts.unknownArtist}</span>
                <span className={styles.origin}>
                  {art.setName} · {art.set} {art.number} · {art.releasedAt.slice(0, 4)}
                </span>
              </button>
              <details className={styles.more}>
                <summary>{texts.sources}</summary>
                {art.editions?.map((e) => {
                  const href = mtgPicsPage(e.set, e.number);
                  return href ? (
                    <a target="_blank" rel="noreferrer" key={`${e.set}:${e.number}`} href={href}>
                      MTGPics · {e.set} {e.number} ↗
                    </a>
                  ) : (
                    <span key={e.set + e.number}>
                      {e.set} {e.number}{" "}
                    </span>
                  );
                })}
                <label>
                  {texts.compare}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/avif"
                    multiple
                    onChange={(event) => {
                      const files = Array.from(event.currentTarget.files ?? []);
                      event.currentTarget.value = "";
                      if (files.length) void pick(art, files);
                    }}
                  />
                </label>

                {comparison?.id === art.id && (
                  <button
                    type="button"
                    onClick={() => {
                      onChoose(comparison.image, art.artist);
                      dialog.current?.close();
                    }}
                  >
                    {comparison.result}
                  </button>
                )}
              </details>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
