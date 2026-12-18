import { useEffect, useRef, useState } from "react";
import type { Job } from "./deckModel";

/** « 1 min 05 s », as the desktop clock writes durations. */
export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)} min ${String(whole % 60).padStart(2, "0")} s`;
}

const FINAL_TEXT: Record<string, string> = {
  complete: "Préparation terminée.", cancelled: "Préparation arrêtée.", failed: "La préparation a échoué.",
};
// A preparation shorter than this, such as reopening a saved deck, ends without a sound.
const SOUND_AFTER_SECONDS = 5;

let audio: AudioContext | null = null;
/** Called from the click that starts the work: browsers only allow sound after a user action. */
export function primeCompletionSound() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch { audio = null; }
}
/** Two soft notes, the web counterpart of the desktop's end-of-preparation sound. */
export function playCompletionSound() {
  const context = audio;
  if (!context || context.state !== "running") return;
  const start = context.currentTime + 0.02;
  [659.25, 987.77].forEach((frequency, position) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const at = start + position * 0.14;
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.1, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.45);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.5);
  });
}

type Timing = { id: string; seen: number; received: number; server: number | null; ended: number | null };
type Phase = { stage: string; started: number; ended: number | null; detail: string };

/** Stage, count, elapsed time, warnings and the phases seen, like the desktop status bar and journal. */
export function PreparationProgress({ job, onStop }: { job: Job; onStop: () => void }) {
  const busy = job.status === "running" || job.status === "queued";
  const [now, setNow] = useState(() => performance.now());
  const [timing, setTiming] = useState<Timing>(() => {
    const at = performance.now();
    return { id: job.job_id, seen: at, received: at, server: job.elapsed_seconds ?? null, ended: busy ? null : at };
  });
  const [phases, setPhases] = useState<{ id: string; list: Phase[] }>({ id: job.job_id, list: [] });
  const wasBusy = useRef(busy);

  useEffect(() => {
    const at = performance.now();
    setTiming(current => {
      const base = current.id === job.job_id ? current : { id: job.job_id, seen: at, received: at, server: null, ended: null };
      return { ...base, received: at, server: job.elapsed_seconds ?? null, ended: busy ? null : base.ended ?? at };
    });
    setNow(at);
  }, [job, busy]);

  useEffect(() => {
    const at = performance.now();
    const detail = job.total !== null ? `${job.completed.toLocaleString("fr-FR")} / ${job.total.toLocaleString("fr-FR")}` : "";
    setPhases(current => {
      const list = current.id === job.job_id ? current.list : [];
      const last = list[list.length - 1];
      const open = last && last.ended === null ? last : null;
      if (!busy) return { id: job.job_id, list: open ? [...list.slice(0, -1), { ...open, ended: at }] : list };
      if (open && open.stage === job.stage) {
        return open.detail === detail ? current : { id: job.job_id, list: [...list.slice(0, -1), { ...open, detail }] };
      }
      const closed = open ? [...list.slice(0, -1), { ...open, ended: at }] : list;
      return { id: job.job_id, list: [...closed, { stage: job.stage, started: at, ended: null, detail }] };
    });
  }, [job.job_id, job.stage, job.completed, job.total, busy]);

  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => setNow(performance.now()), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  const elapsed = timing.server !== null
    ? timing.server + (busy ? Math.max(0, now - timing.received) / 1000 : 0)
    : ((busy ? now : timing.ended ?? now) - timing.seen) / 1000;

  // The end of a preparation followed here: a sound, and the tab title when it is hidden.
  useEffect(() => {
    const finished = wasBusy.current && !busy;
    wasBusy.current = busy;
    if (!finished || job.status !== "complete") return;
    if (elapsed >= SOUND_AFTER_SECONDS) playCompletionSound();
    if (!document.hidden) return;
    const title = document.title;
    document.title = `✓ Deck prêt · ${title}`;
    const restore = () => { if (!document.hidden) { document.title = title; document.removeEventListener("visibilitychange", restore); } };
    document.addEventListener("visibilitychange", restore);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the transition matters
  }, [busy, job.status]);

  const list = phases.id === job.job_id ? phases.list : [];
  const clock = busy ? `Temps écoulé ${formatDuration(elapsed)}` : `Durée totale ${formatDuration(elapsed)}`;
  return <section className={`progress-panel is-${job.status}`} aria-label="Progression">
    <div className="progress-heading">
      <p className="progress-title"><b>{job.stage}</b>{job.total !== null && <span> · {job.completed.toLocaleString("fr-FR")} / {job.total.toLocaleString("fr-FR")}</span>}</p>
      <span className="progress-clock">{clock}</span>
      {busy && <button className="secondary" onClick={onStop} disabled={job.cancellation_requested}>
        {job.cancellation_requested ? "Arrêt demandé…" : "Arrêter"}</button>}
    </div>
    {busy && job.counters && job.stage === "Préparation des cartes" && <p className="progress-sources">
      Gatherer {job.counters.gatherer}/{job.total}
      {job.counters.batches > 0 && <> · Scryfall {job.counters.scryfall}/{job.counters.batches} lots</>}
    </p>}
    {busy && <progress aria-label="Progression de la préparation" {...(job.total !== null && job.total > 0 ? { max: job.total, value: job.completed } : {})} />}
    <p className="progress-status" aria-live="polite">{FINAL_TEXT[job.status] || "Les visuels apparaissent au fur et à mesure."}</p>
    {job.autosave_error && <p role="alert" className="error">{job.autosave_error} Enregistre manuellement après l’arrêt pour conserver ce travail.</p>}
    {(job.problems.length > 0 || list.length > 0) && <div className="progress-details">
      {job.problems.length > 0 && <details className="progress-warnings"><summary>{job.problems.length} avertissement{job.problems.length > 1 ? "s" : ""}</summary>
        <ul>{job.problems.map((problem, position) => <li key={position}>{problem.entry_name ? `${problem.entry_name} : ` : ""}{problem.message}</li>)}</ul>
      </details>}
      {list.length > 0 && <details className="progress-journal"><summary>Journal de préparation</summary>
        <ol>{list.map((phase, position) => <li key={position}>
          <span>{phase.stage}{phase.detail ? ` · ${phase.detail}` : ""}</span>
          <span className="progress-phase-time">{phase.ended === null ? "en cours" : formatDuration((phase.ended - phase.started) / 1000)}</span>
        </li>)}</ol>
        <p className="progress-journal-note">Durées mesurées par cette page ; la durée totale vient du serveur quand il la fournit.</p>
      </details>}
    </div>}
  </section>;
}
