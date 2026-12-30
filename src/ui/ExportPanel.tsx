import { useEffect, useRef, useState } from "react";
import { createPdf } from "../adapters/pdf-client.ts";
import type { CardFace } from "../domain/card.ts";
import { cutMarks, layoutPages, listSurfaces, type PrintProfile } from "../domain/sheet.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./ExportPanel.module.css";

const PROFILES: PrintProfile[] = ["massicot", "historique"];
const FILE_NAME = "phyrexian-foundry.pdf";
/** Délai laissé au navigateur pour lire le fichier avant de libérer sa mémoire. */
const RELEASE_DELAY_MS = 10_000;
/** Raison d'arrêt : la liste n'est plus celle du PDF en cours. */
const LIST_CHANGED = "list-changed";

type Job =
  | { state: "idle" | "done" | "stopped" | "changed" | "failed" }
  | { state: "running"; done: number; total: number };
type Props = { entries: { quantity: number; faces: CardFace[] }[]; missingCount: number };

function download(pdf: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(pdf);
  link.download = FILE_NAME;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), RELEASE_DELAY_MS);
}

export function ExportPanel({ entries, missingCount }: Props) {
  const texts = useTexts().export;
  const [profile, setProfile] = useState<PrintProfile>("massicot");
  const [job, setJob] = useState<Job>({ state: "idle" });
  const controller = useRef<AbortController | null>(null);
  // Une nouvelle liste retire ce panneau : l'export en cours s'arrête avec lui.
  useEffect(() => () => controller.current?.abort(), []);
  // Un changement de liste rend périmés un PDF « prêt » et un PDF en cours de création.
  const fingerprint = entries
    .map(({ quantity, faces }) => `${quantity}:${faces.map((face) => face.originalUrl).join(",")}`)
    .join("|");
  useEffect(() => {
    controller.current?.abort(LIST_CHANGED);
    setJob((current) => (current.state === "done" ? { state: "idle" } : current));
  }, [fingerprint]);

  const surfaces = listSurfaces(entries);
  const pages = layoutPages(surfaces, profile);
  const cardCount = entries.reduce((total, { quantity }) => total + quantity, 0);
  const isRunning = job.state === "running";

  const create = async () => {
    // Vérifié ici et non sur l'affichage : un double clic arrive avant le nouveau rendu.
    if (controller.current) return;
    const current = new AbortController();
    controller.current = current;
    const { signal } = current;
    const total = new Set(surfaces.map(({ imageUrl }) => imageUrl)).size;
    setJob({ state: "running", done: 0, total });
    try {
      const pdf = await createPdf(
        pages,
        pages.map((page) => cutMarks(profile, page.length)),
        (done, total) => {
          if (!signal.aborted) setJob({ state: "running", done, total });
        },
        signal,
      );
      if (signal.aborted) return;
      download(pdf);
      setJob({ state: "done" });
    } catch {
      setJob({
        state: !signal.aborted ? "failed" : signal.reason === LIST_CHANGED ? "changed" : "stopped",
      });
    } finally {
      controller.current = null;
    }
  };

  const messages = {
    idle: "",
    running: texts.running,
    done: texts.done,
    stopped: texts.stopped,
    changed: texts.changed,
    failed: "",
  };

  return (
    <section className={styles.panel} aria-labelledby="export-title">
      <h2 id="export-title">{texts.title}</h2>
      <p className={styles.summary}>{texts.summary(cardCount, surfaces.length, pages.length)}</p>
      {missingCount > 0 && <p className={styles.warning}>{texts.missing(missingCount)}</p>}

      <fieldset className={styles.profiles} disabled={isRunning}>
        <legend>{texts.profile}</legend>
        {PROFILES.map((value) => (
          <label key={value}>
            <input
              checked={profile === value}
              name="print-profile"
              onChange={() => {
                setProfile(value);
                setJob({ state: "idle" });
              }}
              type="radio"
              value={value}
            />
            {texts.profiles[value]}
          </label>
        ))}
      </fieldset>

      <div className={styles.actions}>
        {/* aria-disabled et non disabled : le focus du clavier reste sur le bouton. */}
        <button aria-disabled={isRunning} data-variant="primary" onClick={create} type="button">
          {texts.create}
        </button>
        {isRunning && (
          <button onClick={() => controller.current?.abort()} type="button">
            {texts.stop}
          </button>
        )}
      </div>

      {isRunning && (
        <div className={styles.progress}>
          <progress aria-label={texts.running} max={job.total} value={job.done} />
          <span>{texts.progress(job.done, job.total)}</span>
        </div>
      )}
      <p aria-live="polite" className={styles.message}>
        {messages[job.state]}
      </p>
      {job.state === "failed" && (
        <p className={styles.warning} role="alert">
          {texts.failed}
        </p>
      )}
    </section>
  );
}
