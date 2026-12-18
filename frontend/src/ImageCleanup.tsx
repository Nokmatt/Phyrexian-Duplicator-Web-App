import { Activity } from "./Activity";
import { useState } from "react";

type Usage = { bytes: number; files: number; failed: number };

export function ImageCleanup() {
  const [pending, setPending] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [message, setMessage] = useState("");
  async function check(remove: boolean) {
    setPending(true);
    setMessage("");
    try {
      const result = await fetch("/api/cache/images", remove
        ? { method: "DELETE", headers: { "X-Confirm-Cleanup": "images" } } : { cache: "no-store" });
      const data = await result.json();
      if (!result.ok) throw new Error(data.detail || "Cache indisponible.");
      setUsage(remove ? null : data);
      if (remove) setMessage(`${data.files} fichier(s) supprimé(s). ${data.failed ? data.failed + " échec(s)." : ""}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Nettoyage indisponible.");
    } finally { setPending(false); }
  }
  return <section className="cache-tools" aria-label="Cache des images">
    {usage ? <>
      <p>{usage.files} fichier(s) · {(usage.bytes / 1048576).toFixed(1)} Mio.
        Seules les miniatures et les images téléchargées inutilisées seront supprimées.
        Les decks, originaux utilisés, visuels personnalisés et PDF sont conservés.</p>
      <button type="button" className="secondary" disabled={pending || !usage.files} onClick={() => void check(true)}>Vider le cache des images</button>
      <button type="button" className="secondary" disabled={pending} onClick={() => setUsage(null)}>Annuler</button>
    </> : <button type="button" className="secondary" disabled={pending} onClick={() => void check(false)}>Gérer le cache des images</button>}
    {pending ? <Activity>{usage ? "Nettoyage du cache…" : "Analyse du cache…"}</Activity> : <span role="status">{message}</span>}
  </section>;
}
