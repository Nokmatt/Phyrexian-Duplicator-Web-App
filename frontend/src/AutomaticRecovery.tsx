import { useEffect, useState } from "react";
import { Activity } from "./Activity";

type Point = { job_id: string; completed: number; total: number; saved_at: number };
type Draft = { draft_id: string; name: string; count: number; saved_at: number };

export function AutomaticRecovery({ onResume }: { onResume: (jobId: string, metadata?: unknown) => void }) {
  const [latest, setLatest] = useState<Point | Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read<T>(url: string): Promise<T[]> {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error();
      return response.json();
    }
    Promise.all([read<Point>("/api/automatic-checkpoints"), read<Draft>("/api/finished-drafts")])
      .then(([points, drafts]) => {
        if (signal.aborted) return;
        const latest = [...points, ...drafts].reduce<Point | Draft | null>((best, item) =>
          !best || (item.saved_at ?? 0) > (best.saved_at ?? 0) ? item : best, null);
        setLatest(latest);
      })
      .catch(() => { if (!signal.aborted) setError("Impossible de vérifier les sauvegardes automatiques."); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function open(path: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(path, { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(typeof body.detail === "string" ? body.detail : "Reprise impossible.");
      }
      const body = await response.json();
      onResume(body.job_id, body.metadata);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reprise impossible.");
    } finally { setBusy(false); }
  }

  if (loading) return <Activity>Recherche du dernier deck…</Activity>;
  if (!latest && !error) return null;
  return <section className="progress-panel" aria-labelledby="automatic-title">
    <h2 id="automatic-title">Travaux récupérables</h2>
    <p>La dernière sauvegarde effectivement écrite est conservée. Les modifications encore en cours peuvent devoir être refaites. Une sauvegarde téléchargée reste recommandée.</p>
    {error && <p role="alert" className="error">{error}</p>}
    {latest && ("job_id" in latest
      ? <p>Cartes préparées : {latest.completed} / {latest.total} <button type="button" className="secondary" disabled={busy}
          onClick={() => void open(`/api/automatic-checkpoints/${latest.job_id}/resume`)}>Reprendre</button></p>
      : <p>{latest.name} · {latest.count} cartes <button type="button" className="secondary" disabled={busy}
          onClick={() => void open(`/api/finished-drafts/${latest.draft_id}/open`)}>Ouvrir {latest.name}</button></p>)}
    {busy && <Activity>Reprise du dernier deck…</Activity>}
  </section>;
}
