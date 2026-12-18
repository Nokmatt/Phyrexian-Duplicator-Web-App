import { Activity } from "./Activity";
import { useEffect, useMemo, useState } from "react";
import { printWarnings, type DeckEntry } from "./deckModel";
import { formatDuration, playCompletionSound, primeCompletionSound } from "./PreparationProgress";
import "./print.css";

export type PrintSettings = {duplex:boolean; back_mode:"official"|"custom"; back_asset_id?:string};
type Progress = {job_id:string; status:string; stage:string; completed:number; total:number|null; problems:{message:string}[]; cancellation_requested:boolean};
async function request(url:string, options?:RequestInit) { const result=await fetch(url,options); if (!result.ok) { const body=await result.json().catch(()=>({})); throw new Error(typeof body.detail === "string" ? body.detail : `Erreur ${result.status}`); } return result.json(); }
function suggested(entries:DeckEntry[]) { const commander=entries.find(e=>e.board==="commander" && e.quantity > 0)?.name || "deck"; const safe=commander.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9-]+/g,"").toLowerCase().slice(0,80) || "deck"; return `Deck-${safe}.pdf`; }
export function PrintPanel({jobId,entries,onBack,onReview,settings,onSettings}:{jobId:string;entries:DeckEntry[];onBack:()=>void;onReview:(entry?:DeckEntry,copy?:number)=>void;settings:PrintSettings;onSettings:(value:PrintSettings)=>void}) {
  const [filename,setFilename]=useState(()=>suggested(entries)); const [duplex,setDuplex]=useState(settings.duplex); const [backMode,setBackMode]=useState<"official"|"custom">(settings.back_mode); const [back,setBack]=useState<File|null>(null); const [backId,setBackId]=useState(settings.back_asset_id || "");
  const [progress,setProgress]=useState<Progress|null>(null); const [error,setError]=useState(""); const [submitting,setSubmitting]=useState("");
  const [stopping, setStopping] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [trackingError, setTrackingError] = useState(false);
  const busy=Boolean(submitting) || progress?.status === "running" || progress?.status === "queued";
  const warnings = useMemo(() => entries.flatMap(entry =>
    printWarnings(entry).map(face => ({entry, ...face}))), [entries]);
  const incomplete = warnings.some(warning => warning.missing);
  const [confirmLow, setConfirmLow] = useState(false);
  const exportId = progress?.job_id;
  const running = progress?.status === "queued" || progress?.status === "running";
  useEffect(() => {
    if (!running || !exportId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    const tick = () => setElapsed((performance.now() - startedAt) / 1000);
    const clock = window.setInterval(tick, 1000);
    async function poll() {
      try {
        const next: Progress = await request(`/api/exports/${exportId}`, { signal });
        if (signal.aborted) return;
        setTrackingError(false);
        setProgress(current => !current || current.job_id !== exportId || (current.cancellation_requested && !next.cancellation_requested
          && ["running", "queued"].includes(next.status)) ? current : next);
        if (!["running", "queued"].includes(next.status)) {
          tick();
          if (next.status === "complete") playCompletionSound();
          return;
        }
      } catch {
        if (signal.aborted) return;
        setTrackingError(true);
      }
      timer = window.setTimeout(poll, 750);
    }
    timer = window.setTimeout(poll, 750);
    return () => { controller.abort(); window.clearTimeout(timer); window.clearInterval(clock); };
  }, [exportId, running, startedAt]);
  useEffect(()=>{onSettings({duplex,back_mode:backMode,...(backId ? {back_asset_id:backId}:{})});},[duplex,backMode,backId,onSettings]);
  async function uploadBack(file:File|null) { setBack(file);setBackId("");if(!file)return;setSubmitting("Import du dos personnalisé…");setError("");try { const uploaded=await request(`/api/preparations/${jobId}/back-image`,{method:"POST",body:file});setBackId(uploaded.asset_id); }catch(e){setError(e instanceof Error?e.message:"Import du dos impossible.");}finally{setSubmitting("");} }
  async function generate(event:React.FormEvent) { event.preventDefault();
    if (busy || incomplete) return;
    if (warnings.length && !confirmLow) { setConfirmLow(true); return; }
    primeCompletionSound();
    setStartedAt(performance.now()); setElapsed(0); setTrackingError(false); setProgress(null);
    setConfirmLow(false); setError("");setSubmitting("Préparation du PDF…"); try { let asset=backId; if(duplex && backMode==="custom") { if(!back && !asset) throw new Error("Choisis une image de dos personnalisée."); if(!asset && back) { const uploaded=await request(`/api/preparations/${jobId}/back-image`,{method:"POST",body:back}); asset=uploaded.asset_id;setBackId(asset); } } const started=await request(`/api/preparations/${jobId}/exports`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({filename,duplex,back_mode:backMode,...(duplex && backMode==="custom" ? {back_asset_id:asset} : {})})}); setProgress({job_id:started.job_id,status:"queued",stage:"En attente",completed:0,total:null,problems:[],cancellation_requested:false}); } catch(e) {setError(e instanceof Error?e.message:"Génération impossible.");} finally {setSubmitting("");} }
  async function stop() {
    if (!progress || stopping) return;
    setStopping(true);
    try {
      const result = await request(`/api/exports/${progress.job_id}/cancel`, {method:"POST"});
      setProgress(current => current?.job_id === progress.job_id && ["queued", "running"].includes(current.status) ? result : current);
    } catch (e) { setError(e instanceof Error ? e.message : "Arrêt impossible."); }
    finally { setStopping(false); }
  }
  return <section className="print-panel" aria-labelledby="print-title"><button className="secondary" type="button" onClick={onBack}>← Retour aux cartes</button><div className="print-intro"><span className="eyebrow">ÉTAPE 02</span><h2 id="print-title">Préparer l’impression</h2><p>A4 · 9 cartes par page · 63,5 × 88,9 mm. Imprime à 100 % sans ajustement automatique.</p></div>
    {warnings.length > 0 && <details className="print-warning">
      <summary>{warnings.length} visuel(s) à vérifier avant impression</summary>
      <p>Choisis un exemplaire pour modifier son édition.</p>
      <ul>{warnings.map(({entry,copy,face,dpi,missing}) =>
        <li key={`${entry.index}-${copy}-${face}`}>
          <button type="button" className="secondary" disabled={busy} onClick={() => onReview(entry, copy)}>
            {entry.name} · exemplaire {copy + 1} · face {face + 1} · {missing ? "original manquant" :
              dpi === null ? "résolution inconnue" : `${Math.floor(dpi)} DPI`}
          </button>
        </li>)}</ul>
      <button className="secondary" type="button" disabled={busy} onClick={() => onReview()}>Revoir toutes les cartes concernées</button>
    </details>}
    {incomplete && <p className="error" role="alert">Il manque un original. Corrige ou retire la carte avant d’imprimer.</p>}
    <form onSubmit={generate}><label htmlFor="pdf-name">Nom du fichier PDF</label><input id="pdf-name" type="text" disabled={busy} maxLength={150} value={filename} onChange={e=>setFilename(e.target.value)} required /><label className="print-checkbox"><input type="checkbox" disabled={busy} checked={duplex} onChange={e=>setDuplex(e.target.checked)} /> Imprimer en recto verso</label>
    {duplex && <fieldset className="print-backs" disabled={busy}><legend>Dos des cartes</legend><label><input type="radio" name="back" checked={backMode==="official"} onChange={()=>setBackMode("official")} /> Dos Magic classique</label><label><input type="radio" name="back" checked={backMode==="custom"} onChange={()=>setBackMode("custom")} /> Dos personnalisé</label>{backMode==="custom" && <><label htmlFor="back-image">Image du dos</label><input id="back-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>void uploadBack(e.target.files?.[0]||null)} required={!backId} /><p>Pour 300 DPI : au moins 750 × 1 050 pixels, en portrait.</p></>}<p>Pour le recto verso, retourne les feuilles sur le bord long.</p></fieldset>}
    {error && <p className="error" role="alert">{error}</p>}<button type="submit" className="primary" disabled={busy || incomplete}>
      {confirmLow ? "Imprimer malgré la faible résolution" : "Générer le PDF"}
    </button>
    {confirmLow && <div role="alert"><p>Au moins une face est sous 200 DPI ou sa résolution est inconnue. Le texte peut être flou.</p>
      <button type="button" className="secondary" onClick={()=>setConfirmLow(false)}>Annuler</button></div>}</form>
    {submitting && <Activity>{submitting}</Activity>}
    {trackingError && running && <p role="alert">Suivi de la génération indisponible. Nouvelle tentative en cours…</p>}
    {progress && <div className="print-progress" aria-live="polite"><p><strong>{progress.stage}</strong>{progress.total!==null?` · ${progress.completed} / ${progress.total}`:""}</p><p>{running ? "Temps écoulé" : "Durée"} {formatDuration(elapsed)}</p>{running && <progress aria-label="Progression de génération" {...(progress.total ? {max:progress.total,value:progress.completed}:{})}/>} {running && <button className="secondary" type="button" disabled={stopping || progress.cancellation_requested} onClick={stop}>{stopping || progress.cancellation_requested?"Arrêt demandé…":"Arrêter la génération"}</button>}{progress.status==="complete" && <p><a className="primary print-download" href={`/api/exports/${progress.job_id}/download`}>Télécharger le PDF</a></p>}{progress.status==="failed" && <p role="alert">{progress.problems.map(p=>p.message).join(" ") || "La génération a échoué."}</p>}{progress.status==="cancelled" && <p>Génération arrêtée.</p>}</div>}
  </section>;
}
