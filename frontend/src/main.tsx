import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DeckView, type DeckEntry } from "./DeckView";
import { EditionDialog } from "./EditionDialog";
import { PrintPanel, type PrintSettings } from "./PrintPanel";
import { LibraryPanel, SaveDeckPanel } from "./LibraryPanel";
import { AutomaticRecovery } from "./AutomaticRecovery";
import "./app.css";

type Job = { job_id: string; status: string; stage: string; completed: number; total: number | null; entries: DeckEntry[]; problems: { code: string; message: string; entry_name: string }[]; cancellation_requested: boolean; autosave_error?: string | null };
async function api(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  if (!response.ok) { let detail = `Erreur ${response.status}`; try { const data = await response.json(); if (typeof data.detail === "string") detail = data.detail; } catch { /* use status */ } throw new Error(detail); }
  return response.json();
}
// Progress, autosave and form updates must not redraw an unchanged deck.
const PreparedDeck = memo(DeckView);

function App() {
  const [kind, setKind] = useState<"text" | "url">("text");
  const [source, setSource] = useState("");
  const [fr, setFr] = useState(true); const [en, setEn] = useState(true); const [tokens, setTokens] = useState(true);
  const [job, setJob] = useState<Job | null>(null); const [error, setError] = useState("");
  const [printSettings, setPrintSettings] = useState<PrintSettings>({duplex:false,back_mode:"official"});
  const [showLibrary, setShowLibrary] = useState(false); const [libraryRevision, setLibraryRevision] = useState(0);
  const [showPrint, setShowPrint] = useState(false);
  const [editing, setEditing] = useState<DeckEntry | null>(null); const [theme, setTheme] = useState<"dark" | "light">("dark");
  const file = useRef<HTMLInputElement>(null);
  const [recover, setRecover] = useState<Job | null>(null);
  const [draftStatus, setDraftStatus] = useState<{pending:boolean;error:string|null;saved?:boolean}|null>(null);
  const [settingsError, setSettingsError] = useState("");
  const [settingsPending, setSettingsPending] = useState(false);
  const settingsQueue = useRef<Promise<void>>(Promise.resolve());
  const settingsVersion = useRef(0);
  const [customOpen, setCustomOpen] = useState(false); const [customName, setCustomName] = useState(""); const [customType, setCustomType] = useState("Créature"); const [customQuantity, setCustomQuantity] = useState(1); const [customImage, setCustomImage] = useState<File | null>(null);
  const [adding, setAdding] = useState(false); const [addition, setAddition] = useState(""); const [addingBusy, setAddingBusy] = useState(false);
  const busy = job?.status === "running" || job?.status === "queued";
  useEffect(() => {
    if (!job || !busy) return;
    const controller = new AbortController();
    const id = job.job_id;
    const message = "Impossible de suivre la préparation. Vérifie que le serveur fonctionne.";
    let timer: number | undefined;
    async function poll() {
      try {
        const next: Job = await api(`/api/preparations/${id}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setError(previous => previous === message ? "" : previous);
        setJob(current => {
          if (current?.job_id !== id || !["queued", "running"].includes(current.status)) return current;
          // A snapshot sent before the stop request must not re-enable the button.
          if (current.cancellation_requested && !next.cancellation_requested && ["queued", "running"].includes(next.status)) return current;
          return next;
        });
        if (!["queued", "running"].includes(next.status)) return;
      } catch {
        if (controller.signal.aborted) return;
        setError(message);
      }
      // Large catalogues can take longer than the polling interval to transfer.
      timer = window.setTimeout(poll, 900);
    }
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [job?.job_id, busy]);
  useEffect(() => {
    if (!job || job.status !== "complete") {setDraftStatus(null); return;}
    let stopped=false; const poll=()=>{api(`/api/preparations/${job.job_id}/draft-status`).then(status=>{if(!stopped)setDraftStatus(status);}).catch(()=>{if(!stopped)setDraftStatus({pending:false,error:"Suivi de la sauvegarde automatique indisponible."});});};
    poll(); const timer=window.setInterval(poll, 2000); return()=>{stopped=true;window.clearInterval(timer);};
  }, [job?.job_id, job?.status]);
  useEffect(() => {
    if (!job || job.status !== "complete" || (printSettings.duplex && printSettings.back_mode === "custom" && !printSettings.back_asset_id)) return;
    const version=++settingsVersion.current;let active=true;setSettingsPending(true);
    const timer=window.setTimeout(()=>{
      // Requests are serialized: aborting a fetch cannot undo a server-side write.
      const task=settingsQueue.current.then(()=>api(`/api/preparations/${job.job_id}/draft-settings`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(printSettings)}));
      settingsQueue.current=task.then(()=>undefined,()=>undefined);
      task.then(()=>api(`/api/preparations/${job.job_id}/draft-status`)).then(status=>{if(active&&settingsVersion.current===version){setDraftStatus(status);setSettingsError("");setSettingsPending(false);}}).catch(()=>{if(active&&settingsVersion.current===version){setSettingsError("Les options d’impression n’ont pas été sauvegardées automatiquement.");setSettingsPending(false);}});
    },400);
    return()=>{active=false;window.clearTimeout(timer);};
  }, [job?.job_id, job?.status, printSettings]);
  async function start(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (!fr && !en) { setError("Choisis au moins une langue pour la recherche."); return; }
    try { const result = await api("/api/preparations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, source, languages: [...(fr ? ["fr"] : []), ...(en ? ["en"] : [])], include_tokens: tokens }) }); setRecover(null); setShowPrint(false); setPrintSettings({duplex:false,back_mode:"official"}); setJob({ job_id: result.job_id, status: "queued", stage: "En attente", completed: 0, total: null, entries: [], problems: [], cancellation_requested: false }); }
    catch (e) { setError(e instanceof Error ? e.message : "Préparation impossible."); }
  }
  async function addCards(event: React.FormEvent) {
    event.preventDefault(); if (!job || !addition.trim()) return;
    setAddingBusy(true); setError("");
    try {
      const created = await api(`/api/preparations/${job.job_id}/additions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({source: addition, languages: [...(fr ? ["fr"] : []), ...(en ? ["en"] : [])], include_tokens: tokens}) });
      const next = await api(`/api/preparations/${created.job_id}`); setRecover(job); setJob(next); setAdding(false); setAddition("");
    } catch (e) { setError(e instanceof Error ? e.message : "Ajout impossible."); }
    finally { setAddingBusy(false); }
  }
  async function addCustom(event: React.FormEvent) {
    event.preventDefault(); if (!job || !customImage) return;
    setAddingBusy(true); setError("");
    try {
      const params = new URLSearchParams({ name: customName, card_type: customType, quantity: String(customQuantity) });
      const next = await api(`/api/preparations/${job.job_id}/custom-entry?${params}`, { method: "POST", body: customImage });
      setJob(next); setCustomOpen(false); setCustomName(""); setCustomQuantity(1); setCustomImage(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Ajout personnalisé impossible."); }
    finally { setAddingBusy(false); }
  }
  async function saveCheckpoint() {
    if (!job) return; setError("");setAddingBusy(true);
    try { await api(`/api/preparations/${job.job_id}/save-checkpoint`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:"Préparation interrompue"})});setLibraryRevision(v=>v+1);setShowLibrary(true); }
    catch(e) {setError(e instanceof Error?e.message:"Enregistrement impossible.");} finally {setAddingBusy(false);}
  }
  async function stop() {
    if (!job) return;
    try {
      const result: Job = await api(`/api/preparations/${job.job_id}/cancel`, { method: "POST" });
      setJob(current => current?.job_id === job.job_id && ["queued", "running"].includes(current.status)
        ? result : current);
    } catch (e) { setError(String(e)); }
  }
  const preparedId = job?.job_id;
  const change = useCallback(async (entry: DeckEntry, quantity: number) => {
    if (!preparedId) return;
    try {
      const updated: Job = await api(`/api/preparations/${preparedId}/entries/${entry.index}`, {
        method: quantity ? "PATCH" : "DELETE",
        headers: { "Content-Type": "application/json" },
        ...(quantity ? { body: JSON.stringify({ quantity }) } : {}),
      });
      setJob(current => current?.job_id === preparedId ? updated : current);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Modification impossible.");
    }
  }, [preparedId]);
  const remove = useCallback((entry: DeckEntry) => void change(entry, 0), [change]);
  return <div className="app" data-theme={theme}>
    <header className="app-header"><div><span className="eyebrow">PHYREXIAN DUPLICATOR</span><h1>Prépare ton deck</h1><p>Choisis tes cartes et vérifie chaque visuel avant impression.</p></div><button className="secondary" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "☼ Mode clair" : "☾ Mode sombre"}</button></header>
    <nav aria-label="Étapes" className="steps"><span aria-current={!showPrint && !showLibrary ? "step" : undefined}><b>01</b> Importer et préparer</span><span aria-current={showPrint ? "step" : undefined}><b>02</b> Imprimer</span><button type="button" className="secondary" onClick={()=>{setShowLibrary(true);setShowPrint(false);}}>Gestion des decks</button></nav>
    <main>{!showLibrary && !showPrint && !job && <AutomaticRecovery onResume={(id,metadata)=>{const saved=(metadata || {}) as {duplex?:boolean;back_mode?:"official"|"custom";back?:{asset_id?:string}};setPrintSettings({duplex:!!saved.duplex,back_mode:saved.back_mode || "official",...(saved.back?.asset_id ? {back_asset_id:saved.back.asset_id}:{})});setRecover(null);setJob({job_id:id,status:"queued",stage:"Reprise de la préparation",completed:0,total:null,entries:[],problems:[],cancellation_requested:false});}} />}{showLibrary && <LibraryPanel revision={libraryRevision} onBack={()=>setShowLibrary(false)} onOpen={(id,metadata)=>{const saved=(metadata || {}) as {duplex?:boolean;back_mode?:"official"|"custom";back?:{asset_id?:string}};setPrintSettings({duplex:!!saved.duplex,back_mode:saved.back_mode || "official",...(saved.back?.asset_id ? {back_asset_id:saved.back.asset_id}:{})});setShowLibrary(false);setShowPrint(false);setRecover(null);setJob({job_id:id,status:"queued",stage:"Ouverture du deck",completed:0,total:null,entries:[],problems:[],cancellation_requested:false});}} />}{!showLibrary && showPrint && job && <PrintPanel jobId={job.job_id} entries={job.entries} onBack={()=>setShowPrint(false)} settings={printSettings} onSettings={setPrintSettings} />}{!showPrint && !showLibrary && <><section className="import-panel" aria-labelledby="import-title"><div className="panel-heading"><div><span className="eyebrow">TON DECK</span><h2 id="import-title">Importer les cartes</h2></div><button className="secondary" type="button" onClick={() => file.current?.click()}>Importer un fichier</button><input ref={file} type="file" accept=".txt,text/plain" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) { setSource(await f.text()); setKind("text"); } e.target.value = ""; }} /></div>
      <form onSubmit={start}><fieldset className="mode"><legend>Source du deck</legend><label><input type="radio" checked={kind === "text"} onChange={() => setKind("text")} /> Decklist à coller</label><label><input type="radio" checked={kind === "url"} onChange={() => setKind("url")} /> Lien public</label></fieldset>
      <label className="field-label" htmlFor="source">{kind === "text" ? "Decklist" : "URL Moxfield, Archidekt ou EDHREC"}</label>{kind === "text" ? <textarea id="source" value={source} onChange={e => setSource(e.target.value)} placeholder={'1 Sol Ring\n1 Forest\n//Commander\n1 Nom du commandant'} rows={5} required /> : <input id="source" type="url" value={source} onChange={e => setSource(e.target.value)} placeholder="https://…" required />}
      <div className="form-footer"><fieldset className="options"><legend>Recherche</legend><label><input type="checkbox" checked={fr} onChange={e => setFr(e.target.checked)} /> Français</label><label><input type="checkbox" checked={en} onChange={e => setEn(e.target.checked)} /> Anglais</label><label><input type="checkbox" checked={tokens} onChange={e => setTokens(e.target.checked)} /> Tokens associés</label></fieldset><button className="primary" disabled={!!busy}>Préparer les visuels <span aria-hidden="true">→</span></button></div>
      {error && !adding && !customOpen && <p role="alert" className="error">{error}</p>}</form></section>
    {job && <section className="progress-panel" aria-label="Progression"><div className="progress-heading"><div><b>{job.stage}</b><span>{job.total !== null ? ` · ${job.completed} / ${job.total}` : ""}</span></div>{busy && <button className="secondary" onClick={stop} disabled={job.cancellation_requested}>{job.cancellation_requested ? "Arrêt demandé…" : "Arrêter"}</button>}</div>{busy && <progress aria-label="Progression de la préparation" {...(job.total !== null && job.total > 0 ? { max: job.total, value: job.completed } : {})} />}<p aria-live="polite">{job.status === "complete" ? "Préparation terminée." : job.status === "cancelled" ? "Préparation arrêtée." : job.status === "failed" ? "La préparation a échoué." : "Les visuels apparaissent au fur et à mesure."}</p>{job.autosave_error && <p role="alert" className="error">{job.autosave_error} Enregistre manuellement après l’arrêt pour conserver ce travail.</p>}{job.problems.length > 0 && <details><summary>{job.problems.length} avertissement(s)</summary><ul>{job.problems.map((p, i) => <li key={i}>{p.entry_name ? `${p.entry_name} : ` : ""}{p.message}</li>)}</ul></details>}</section>}
    {job && ["cancelled", "failed"].includes(job.status) && <p><button className="secondary" disabled={addingBusy} onClick={()=>void saveCheckpoint()}>Enregistrer la préparation interrompue</button></p>}
    {recover && job && ["cancelled", "failed"].includes(job.status) && <p><button className="secondary" onClick={() => {setJob(recover); setRecover(null);}}>Reprendre le deck précédent</button></p>}
    {job && job.status === "complete" && <section className="add-cards" aria-label="Ajouter des cartes">{error && (adding || customOpen) && <p role="alert" className="error">{error}</p>}<button className="secondary" type="button" onClick={() => setAdding(!adding)} aria-expanded={adding}>+ Ajouter des cartes</button> <button className="secondary" type="button" onClick={() => setCustomOpen(!customOpen)} aria-expanded={customOpen}>+ Carte personnalisée</button>{customOpen && <form onSubmit={addCustom}><label htmlFor="custom-name">Nom de la carte</label><input id="custom-name" value={customName} onChange={event => setCustomName(event.target.value)} required maxLength={200} /><label htmlFor="custom-type">Type</label><select id="custom-type" value={customType} onChange={event => setCustomType(event.target.value)}>{["Créature","Planeswalker","Bataille","Éphémère","Rituel","Artefact","Enchantement","Terrain","Parenté","Plan","Phénomène","Stratagème","Conspiration","Donjon","Avant-garde","Token"].map(type => <option key={type}>{type}</option>)}</select><label htmlFor="custom-quantity">Quantité</label><input id="custom-quantity" type="number" min="1" max="500" required value={customQuantity} onChange={event => setCustomQuantity(Number(event.target.value))} /><label htmlFor="custom-image">Image personnalisée</label><input id="custom-image" type="file" accept="image/png,image/jpeg,image/webp" required onChange={event => setCustomImage(event.target.files?.[0] || null)} /><p>Pour 300 DPI : au moins 750 × 1 050 pixels, au format portrait.</p><div className="add-actions"><button type="button" className="secondary" onClick={() => setCustomOpen(false)}>Annuler</button><button type="submit" className="primary" disabled={addingBusy}>Ajouter la carte</button></div></form>}{adding && <form onSubmit={addCards}><label htmlFor="addition">Cartes à ajouter</label><textarea id="addition" value={addition} onChange={event => setAddition(event.target.value)} rows={4} required placeholder="1 Sol Ring" /><p>Une carte par ligne. Le deck déjà préparé reste disponible en cas d’arrêt.</p><div className="add-actions"><button type="button" className="secondary" onClick={() => setAdding(false)}>Annuler</button><button type="submit" className="primary" disabled={addingBusy || (!fr && !en)}>{addingBusy ? "Ajout…" : "Préparer ces cartes"}</button></div></form>}</section>}
    {job && job.entries.length > 0 && <PreparedDeck entries={job.entries} jobId={job.job_id} onChoose={setEditing} onRemove={remove} onQuantity={change} />}
    {job && job.status === "complete" && (draftStatus || settingsError) && <p role={(settingsError || draftStatus?.error) ? "alert" : "status"} className={(settingsError || draftStatus?.error) ? "error" : "draft-status"}>{settingsError || draftStatus?.error || ((settingsPending || draftStatus?.pending) ? "Sauvegarde automatique en cours…" : draftStatus?.saved ? "Deck sauvegardé automatiquement sur ce serveur." : "En attente de sauvegarde automatique…")}</p>}
    {job && job.status === "complete" && job.entries.length > 0 && <SaveDeckPanel key={job.job_id} jobId={job.job_id} entries={job.entries} onSaved={()=>setLibraryRevision(v=>v+1)} settings={printSettings} />}{job && job.status === "complete" && job.entries.length > 0 && <p><button className="primary" type="button" onClick={()=>setShowPrint(true)}>Continuer vers l’impression →</button></p>}</>}</main>{job && editing && <EditionDialog entry={editing} jobId={job.job_id} onClose={() => setEditing(null)} onUpdated={(next: Job) => { setJob(next); setEditing(null); }} />}</div>;
}
const root = document.getElementById("root"); if (!root) throw new Error("Élément racine introuvable"); createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
