import { Activity } from "./Activity";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DEFAULT_DECK_UI, DeckView, type BatchResult, type DeckUiState, type SelectionChange } from "./DeckView";
import { EditionDialog, type EditionOutcome } from "./EditionDialog";
import { RemoveDialog } from "./RemoveDialog";
import { PreparationProgress, primeCompletionSound } from "./PreparationProgress";
import { PrintPanel, type PrintSettings } from "./PrintPanel";
import { LibraryPanel, SaveDeckPanel } from "./LibraryPanel";
import { AutomaticRecovery } from "./AutomaticRecovery";
import { Icon } from "./icons";
import {
  deckSummary, problemsFor, type CardImage, type CopyChoice, type DeckEntry, type EditionFilters, type Job, type Measurements, type Printing,
} from "./deckModel";
import "./app.css";

const tabs = [
  { id: "prepare", label: "Préparation", icon: "editions" },
  { id: "print", label: "Impression", icon: "printer" },
  { id: "library", label: "Gestion des decks", icon: "grid" },
] as const;
type Screen = typeof tabs[number]["id"];

function WorkspaceTabs({ screen, canPrint, onSelect }: {
  screen: Screen; canPrint: boolean; onSelect: (tab: Screen) => void;
}) {
  function navigate(event: React.KeyboardEvent<HTMLDivElement>) {
    const enabled = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:enabled'));
    const current = enabled.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    const target = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: enabled.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = enabled[(target + enabled.length) % enabled.length];
    next.focus();
    next.click();
  }
  return <div role="tablist" aria-label="Espace de travail" className="steps" onKeyDown={navigate}>
    {tabs.map(({ id, label, icon }) => <button key={id} type="button" role="tab" id={`tab-${id}`}
      aria-selected={screen === id} aria-controls={`panel-${id}`} tabIndex={screen === id ? 0 : -1}
      disabled={id === "print" && !canPrint}
      title={id === "print" && !canPrint ? "Prépare au moins une carte pour imprimer" : undefined}
      onClick={() => onSelect(id)}><Icon name={icon} size={18} />{label}</button>)}
  </div>;
}

class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfter: number | null) { super(message); }
}
async function api(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  if (!response.ok) {
    let detail = `Erreur ${response.status}`;
    try { const data = await response.json(); if (typeof data.detail === "string") detail = data.detail; } catch { /* use status */ }
    const retry = Number(response.headers.get("Retry-After"));
    throw new ApiError(detail, response.status, Number.isFinite(retry) && retry > 0 ? retry : null);
  }
  return response.json();
}
const JSON_HEADERS = { "Content-Type": "application/json", "X-Deck-Changes": "1" };
const failure = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;
function pause(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const timer = window.setTimeout(resolve, milliseconds);
    signal.addEventListener("abort", () => { window.clearTimeout(timer); resolve(); }, { once: true });
  });
}
type SavedMetadata = { duplex?: boolean; back_mode?: "official" | "custom"; back?: { asset_id?: string } };
function savedSettings(metadata: unknown): PrintSettings {
  const saved = (metadata || {}) as SavedMetadata;
  return { duplex: !!saved.duplex, back_mode: saved.back_mode || "official", ...(saved.back?.asset_id ? { back_asset_id: saved.back.asset_id } : {}) };
}
type StartRequest = { kind: "text" | "url"; source: string; languages: string[]; include_tokens: boolean };
const waitingJob = (job_id: string, stage: string): Job => ({ job_id, status: "queued", stage, completed: 0, total: null, entries: [], problems: [], cancellation_requested: false });
/** The tile's edition button, or nothing while its block of cards is not drawn. */
const cardButton = (index: number) => document.querySelector<HTMLElement>(`#deck-card-${index} .deck-card-image`);
/** Focus once React has drawn the change, and the deck its cards. */
function focusLater(target: () => HTMLElement | null | undefined) {
  requestAnimationFrame(() => requestAnimationFrame(() => target()?.focus()));
}
/** Bring a card's block into view so that it is drawn when the dialog closes. */
function revealCard(index: number) {
  (cardButton(index) || document.querySelector(`[data-entries~="${index}"]`))?.scrollIntoView({ block: "center" });
}
const BATCH_SIZE = 200;

// Progress, autosave and form updates must not redraw an unchanged deck.
const PreparedDeck = memo(DeckView);

type Editing = { index: number; copy?: number; trigger: HTMLElement | null };
type Removing = { index: number; trigger: HTMLElement | null; count: number; pending: CopyChoice[] | null; fromDialog: boolean };

function App() {
  const [kind, setKind] = useState<"text" | "url">("text");
  const [source, setSource] = useState("");
  const [fr, setFr] = useState(true); const [en, setEn] = useState(true); const [tokens, setTokens] = useState(true);
  const [job, setJob] = useState<Job | null>(null); const [error, setError] = useState("");
  const [printSettings, setPrintSettings] = useState<PrintSettings>({duplex:false,back_mode:"official"});
  const [screen, setScreen] = useState<Screen>("prepare");
  // Keep the PDF filename, download and progress while switching tabs.
  // A changed deck invalidates the previous export.
  const [printSession, setPrintSession] = useState<Job | null>(null);
  useEffect(() => {
    setPrintSession(current => screen === "print" || current === job ? job : null);
  }, [screen, job]);
  const [libraryRevision, setLibraryRevision] = useState(0);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [pendingAction, setPendingAction] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const [recover, setRecover] = useState<Job | null>(null);
  // The request of each preparation started here, so that a stopped one can resume with the same list.
  const [requests, setRequests] = useState<Record<string, StartRequest>>({});
  const [draftStatus, setDraftStatus] = useState<{pending:boolean;error:string|null;saved?:boolean}|null>(null);
  const [settingsError, setSettingsError] = useState("");
  const [settingsPending, setSettingsPending] = useState(false);
  const settingsQueue = useRef<Promise<void>>(Promise.resolve());
  const settingsVersion = useRef(0);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [customOpen, setCustomOpen] = useState(false); const [customName, setCustomName] = useState(""); const [customType, setCustomType] = useState("Créature"); const [customQuantity, setCustomQuantity] = useState(1); const [customImage, setCustomImage] = useState<File | null>(null);
  const [adding, setAdding] = useState(false); const [addition, setAddition] = useState(""); const [addingBusy, setAddingBusy] = useState(false);
  // The preparation screen keeps its view (search, filters, layout) while the print or library screen is shown.
  const [deckUi, setDeckUi] = useState<DeckUiState>(DEFAULT_DECK_UI);
  const [measured, setMeasured] = useState<Measurements>({});
  const [order, setOrder] = useState<number[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false); const [removeError, setRemoveError] = useState("");
  const [deckError, setDeckError] = useState("");
  const busy = job?.status === "running" || job?.status === "queued";
  const complete = job?.status === "complete";
  useEffect(() => {
    if (!job || !busy) return;
    const controller = new AbortController();
    const id = job.job_id;
    let cursor = 0;
    const message = "Impossible de suivre la préparation. Vérifie que le serveur fonctionne.";
    let timer: number | undefined;
    async function poll() {
      try {
        const path = `/api/preparations/${id}`;
        const next: Job = await api(path, { signal: controller.signal, headers: { "X-Deck-Since": String(cursor) } });
        const incremental = next.cursor !== undefined;
        const done = !["queued", "running"].includes(next.status);
        if (incremental && done) {
          // Fetch the compact filter/navigation index once, including late token links.
          next.entries = await api(path + "/index", { signal: controller.signal });
        }
        if (controller.signal.aborted) return;
        const start = cursor;
        cursor = next.cursor ?? 0;
        setError(previous => previous === message ? "" : previous);
        setJob(current => {
          if (current?.job_id !== id || !["queued", "running"].includes(current.status)) return current;
          // A snapshot sent before the stop request must not re-enable the button.
          if (current.cancellation_requested && !next.cancellation_requested && ["queued", "running"].includes(next.status)) return current;
          if (!incremental || done) return next;
          const entries = current.entries.length === start && !next.entries.length
            ? current.entries : [...current.entries.slice(0, start), ...next.entries];
          return { ...next, entries };
        });
        if (done) return;
      } catch {
        if (controller.signal.aborted) return;
        setError(message);
      }
      // Large catalogues can take longer than the polling interval to transfer.
      timer = window.setTimeout(poll, cursor ? 650 : 350);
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
      const task=settingsQueue.current.then(()=>api(`/api/preparations/${job.job_id}/draft-settings`,{method:"PUT",headers:JSON_HEADERS,body:JSON.stringify(printSettings)}));
      settingsQueue.current=task.then(()=>undefined,()=>undefined);
      task.then(()=>api(`/api/preparations/${job.job_id}/draft-status`)).then(status=>{if(active&&settingsVersion.current===version){setDraftStatus(status);setSettingsError("");setSettingsPending(false);}}).catch(()=>{if(active&&settingsVersion.current===version){setSettingsError("Les options d’impression n’ont pas été sauvegardées automatiquement.");setSettingsPending(false);}});
    },400);
    return()=>{active=false;window.clearTimeout(timer);};
  }, [job?.job_id, job?.status, printSettings]);

  // Measures, dialogs and messages belong to one preparation.
  const preparedId = job?.job_id;
  useEffect(() => { setMeasured({}); setEditing(null); setRemoving(null); setDeckError(""); }, [preparedId]);

  function begin(next: Job, settings: PrintSettings = {duplex:false,back_mode:"official"}) {
    primeCompletionSound();
    setRecover(null); setScreen("prepare"); setPrintSettings(settings);
    setSettingsOpen(false); setAdding(false); setCustomOpen(false);
    setJob(next);
  }
  async function readDeck(input: HTMLInputElement) {
    const selected = input.files?.[0];
    if (!selected) return;
    setPendingAction("Lecture de la liste de cartes…");
    setError("");
    try {
      setSource(await selected.text());
      setKind("text");
      setSettingsOpen(true);
    } catch { setError("Lecture de la liste impossible."); }
    finally { input.value = ""; setPendingAction(""); }
  }
  async function start(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (!fr && !en) { setError("Choisis au moins une langue pour la recherche."); return; }
    primeCompletionSound();
    setPendingAction("Envoi du deck…");
    const request: StartRequest = { kind, source, languages: [...(fr ? ["fr"] : []), ...(en ? ["en"] : [])], include_tokens: tokens };
    try {
      const result = await api("/api/preparations", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(request) });
      setRequests(current => ({ ...current, [result.job_id]: request }));
      begin(waitingJob(result.job_id, "En attente"));
    }
    catch (e) { setError(failure(e, "Préparation impossible.")); }
    finally { setPendingAction(""); }
  }
  /** Start the stopped preparation again: the server keeps the editions already chosen. */
  async function resume() {
    const request = job && requests[job.job_id];
    if (!job || !request) return;
    setError(""); primeCompletionSound();
    setPendingAction("Reprise de la préparation…");
    try {
      const result = await api("/api/preparations", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ ...request, resume_from: job.job_id }) });
      setRequests(current => ({ ...current, [result.job_id]: request }));
      begin(waitingJob(result.job_id, "En attente"));
    }
    catch (e) { setError(failure(e, "Reprise impossible.")); }
    finally { setPendingAction(""); }
  }
  async function addCards(event: React.FormEvent) {
    event.preventDefault(); if (!job || !addition.trim()) return;
    setAddingBusy(true); setError(""); primeCompletionSound();
    try {
      const created = await api(`/api/preparations/${job.job_id}/additions`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({source: addition, languages: [...(fr ? ["fr"] : []), ...(en ? ["en"] : [])], include_tokens: tokens}) });
      const next = await api(`/api/preparations/${created.job_id}`); setRecover(job); setJob(next); setAdding(false); setAddition("");
    } catch (e) { setError(failure(e, "Ajout impossible.")); }
    finally { setAddingBusy(false); }
  }
  async function addCustom(event: React.FormEvent) {
    event.preventDefault(); if (!job || !customImage) return;
    setAddingBusy(true); setError("");
    try {
      const params = new URLSearchParams({ name: customName, card_type: customType, quantity: String(customQuantity) });
      const next = await api(`/api/preparations/${job.job_id}/custom-entry?${params}`, { method: "POST", body: customImage });
      setJob(next); setCustomOpen(false); setCustomName(""); setCustomQuantity(1); setCustomImage(null);
    } catch (e) { setError(failure(e, "Ajout personnalisé impossible.")); }
    finally { setAddingBusy(false); }
  }
  async function saveCheckpoint() {
    if (!job) return; setError("");setAddingBusy(true);
    try { await api(`/api/preparations/${job.job_id}/save-checkpoint`,{method:"POST",headers:JSON_HEADERS,body:JSON.stringify({name:"Préparation interrompue"})});setLibraryRevision(v=>v+1);setScreen("library"); }
    catch(e) {setError(failure(e,"Enregistrement impossible."));} finally {setAddingBusy(false);}
  }
  async function stop() {
    if (!job || pendingAction) return;
    setPendingAction("Demande d’arrêt…");
    try {
      const result: Job = await api(`/api/preparations/${job.job_id}/cancel`, { method: "POST" });
      setJob(current => current?.job_id === job.job_id && ["queued", "running"].includes(current.status)
        ? result : current);
    } catch (e) { setError(failure(e, "Arrêt impossible.")); }
    finally { setPendingAction(""); }
  }

  // ------------------------------------------------------------ Deck changes
  const accept = useCallback((updated: Job) => setJob(current => {
    if (!current || current.job_id !== updated.job_id) return current;
    if (!updated.changed) return updated;
    const changed = new Set(updated.changed);
    const rows = new Map(updated.entries.map(entry => [entry.index, entry]));
    return { ...current, entries: current.entries.flatMap(entry =>
      changed.has(entry.index) ? (rows.get(entry.index) ?? []) : entry) };
  }), []);
  const changeQuantity = useCallback(async (entry: DeckEntry, quantity: number) => {
    if (!preparedId) return false;
    setDeckError("");
    try {
      accept(await api(`/api/preparations/${preparedId}/entries/${entry.index}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ quantity }) }));
      return true;
    } catch (e) { setDeckError(`${entry.name} : ${failure(e, "modification impossible.")}`); return false; }
  }, [preparedId, accept]);
  const select = useCallback(async (entry: DeckEntry, choices: CopyChoice[]) => {
    if (!preparedId) return false;
    setDeckError("");
    try {
      accept(await api(`/api/preparations/${preparedId}/entries/${entry.index}/selections`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(choices) }));
      return true;
    } catch (e) { setDeckError(`${entry.name} : ${failure(e, "modification impossible.")}`); return false; }
  }, [preparedId, accept]);
  const applyBatch = useCallback(async (changes: SelectionChange[]): Promise<BatchResult | null> => {
    if (!preparedId) return null;
    setDeckError("");
    const total: BatchResult = { applied: 0, failed: [] };
    try {
      for (let start = 0; start < changes.length; start += BATCH_SIZE) {
        const result = await api(`/api/preparations/${preparedId}/selections`, { method: "POST", headers: JSON_HEADERS,
          body: JSON.stringify({ entries: changes.slice(start, start + BATCH_SIZE) }) }) as BatchResult & { job: Job };
        accept(result.job);
        total.applied += result.applied; total.failed.push(...result.failed);
      }
      return total;
    } catch (e) {
      setDeckError(failure(e, "Application impossible."));
      return total.applied ? total : null;
    }
  }, [preparedId, accept]);
  const remember = useCallback((printingId: string, images: CardImage[]) => setMeasured(current => ({ ...current, [printingId]: images })), []);
  const measure = useCallback(async (entry: DeckEntry, printing: Printing, signal: AbortSignal) => {
    if (!preparedId) return null;
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await api(`/api/preparations/${preparedId}/entries/${entry.index}/printings/${encodeURIComponent(printing.id)}/images`, { method: "POST", signal });
        const images = (result.images || []) as CardImage[];
        remember(printing.id, images);
        return images;
      } catch (e) {
        if (signal.aborted) return null;
        // A busy image server asks to wait: retry twice, then count the printing as unmeasurable.
        if (e instanceof ApiError && e.status === 429 && attempt < 2) {
          await pause(Math.min(10, e.retryAfter ?? 2) * 1000, signal);
          if (signal.aborted) return null;
          continue;
        }
        setMeasured(current => current[printing.id] ? current : { ...current, [printing.id]: [] });
        return null;
      }
    }
  }, [preparedId, remember]);
  const updateOrder = useCallback((next: number[]) => setOrder(current => current.length === next.length && current.every((value, position) => value === next[position]) ? current : next), []);
  const orderRef = useRef(order); orderRef.current = order;

  // ------------------------------------------------------------ Edition dialog
  const choose = useCallback((entry: DeckEntry, trigger: HTMLElement | null) => setEditing({ index: entry.index, trigger }), []);
  const editingEntry = editing && job ? job.entries.find(entry => entry.index === editing.index && entry.quantity > 0) ?? null : null;
  const editingRef = useRef(editing); editingRef.current = editing;
  useEffect(() => { if (editing && !editingEntry) setEditing(null); }, [editing, editingEntry]);
  const position = editing ? order.indexOf(editing.index) : -1;
  const neighbour = (delta: -1 | 1) => {
    const index = position < 0 ? undefined : order[position + delta];
    return index === undefined ? null : job?.entries.find(entry => entry.index === index) ?? null;
  };
  const previousCard = neighbour(-1); const nextCard = neighbour(1);
  const printable = Boolean(job?.entries.some(entry => entry.quantity > 0));
  const setEditionFilters = useCallback((filters: EditionFilters) => setDeckUi(current => ({ ...current, editionFilters: filters })), []);
  const reviewPrint = (entry?: DeckEntry, copy = 0) => {
    setScreen("prepare");
    if (entry) {
      setEditing({index: entry.index, copy, trigger: null});
    } else {
      setDeckUi(ui => ({...ui, query: "", section: null,
        review: { indexes: null, saved: {query: ui.query, section: ui.section} }}));
    }
  };
  const openPrint = useCallback(() => {
    setDeckUi(ui => ui.review ? {...ui, ...ui.review.saved, review: null} : ui);
    setScreen("print"); window.scrollTo({ top: 0 }); }, []);
  const finishEditing = useCallback((snapshot: Job | null, then: EditionOutcome) => {
    if (snapshot) accept(snapshot);
    const current = editingRef.current;
    if (!current) return;
    if (then === "previous" || then === "next") {
      // The neighbour in the deck as shown when the button was pressed, like the desktop.
      const at = orderRef.current.indexOf(current.index);
      const target = at < 0 ? undefined : orderRef.current[at + (then === "next" ? 1 : -1)];
      if (target !== undefined) { setEditing({ index: target, trigger: null }); revealCard(target); return; }
    }
    setEditing(null);
    if (then === "print") { openPrint(); return; }
    focusLater(() => (current.trigger?.isConnected ? current.trigger : null) ?? cardButton(current.index));
  }, [accept, openPrint]);

  // ------------------------------------------------------------ Removal
  const askRemove = useCallback((entry: DeckEntry, trigger: HTMLElement | null, count?: number) => {
    setRemoveError("");
    setRemoving({ index: entry.index, trigger, count: count ?? 1, pending: null, fromDialog: false });
  }, []);
  const askRemoveFromDialog = useCallback((entry: DeckEntry, pending: CopyChoice[] | null, trigger: HTMLElement) => {
    setRemoveError("");
    setRemoving({ index: entry.index, trigger, count: 1, pending, fromDialog: true });
  }, []);
  const removingEntry = removing && job ? job.entries.find(entry => entry.index === removing.index && entry.quantity > 0) ?? null : null;
  useEffect(() => { if (removing && !removingEntry && !removeBusy) setRemoving(null); }, [removing, removingEntry, removeBusy]);
  async function confirmRemove(removed: number) {
    const current = removing; const entry = removingEntry;
    if (!current || !entry || !preparedId) return;
    setRemoveBusy(true); setRemoveError("");
    try {
      // Like the desktop, the edition dialog's pending choices are applied before the removal.
      if (current.pending) accept(await api(`/api/preparations/${preparedId}/entries/${entry.index}/selections`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(current.pending) }));
      const remaining = Math.max(0, entry.quantity - removed);
      const at = orderRef.current.indexOf(entry.index);
      const next = remaining || at < 0 ? undefined : orderRef.current[at + 1] ?? orderRef.current[at - 1];
      accept(await api(`/api/preparations/${preparedId}/entries/${entry.index}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ quantity: remaining }) }));
      setRemoving(null);
      if (current.fromDialog) setEditing(null);
      focusLater(() => remaining
        ? (!current.fromDialog && current.trigger?.isConnected ? current.trigger : cardButton(entry.index))
        : (next !== undefined ? cardButton(next) : null) ?? document.getElementById("deck-removed-summary"));
    } catch (e) { setRemoveError(failure(e, "Retrait impossible.")); }
    finally { setRemoveBusy(false); }
  }
  function cancelRemove() {
    const current = removing;
    setRemoving(null);
    if (current) focusLater(() => (current.trigger?.isConnected ? current.trigger : null) ?? cardButton(current.index));
  }

  // ------------------------------------------------------------ Screen
  const lines = source.split(/\r?\n/).filter(line => line.trim()).length;
  const settingsSummary = `Prochaine préparation : ${kind === "url" ? "URL du deck" : lines ? `Decklist · ${lines} ligne${lines > 1 ? "s" : ""}` : "Decklist vide"} · ${[fr && "FR", en && "EN"].filter(Boolean).join(" + ") || "aucune langue"} · ${tokens ? "tokens inclus" : "sans tokens"}`;
  const showSettings = settingsOpen || !job;
  const summary = useMemo(() => job ? deckSummary(job.entries) : "", [job]);
  const draftText = settingsError || draftStatus?.error || ((settingsPending || draftStatus?.pending) ? "Sauvegarde automatique en cours…" : draftStatus?.saved ? "Deck sauvegardé automatiquement sur ce serveur." : "En attente de sauvegarde automatique…");
  const draftProblem = Boolean(settingsError || draftStatus?.error);
  return <div className="app" data-theme={theme} data-prepared={!!job && !showSettings && screen === "prepare"}>
    <header className="app-header"><div><span className="eyebrow">PHYREXIAN DUPLICATOR</span><h1>Prépare ton deck</h1><p>Choisis tes cartes et vérifie chaque visuel avant impression.</p></div><button className="secondary" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "☼ Mode clair" : "☾ Mode sombre"}</button></header>
    <main>
    <WorkspaceTabs screen={screen} canPrint={complete && printable}
      onSelect={tab => tab === "print" ? openPrint() : setScreen(tab)} />
    <div id="panel-prepare" role="tabpanel" aria-labelledby="tab-prepare" hidden={screen !== "prepare"}>
    {screen === "prepare" && !job && <AutomaticRecovery onResume={(id,metadata)=>begin(waitingJob(id,"Reprise de la préparation"),savedSettings(metadata))} />}
    {screen === "prepare" && <>
      <section className={`import-panel${showSettings ? "" : " is-folded"}`} aria-labelledby="import-title">
        <div className="panel-heading"><div><span className="eyebrow">TON DECK</span><h2 id="import-title">Importer les cartes</h2>
          {!showSettings && <p className="settings-summary">{settingsSummary}</p>}</div>
          <div className="panel-actions">
            {showSettings && <button className="secondary" type="button" disabled={!!pendingAction} onClick={() => file.current?.click()}>Importer un fichier</button>}
            {job && <button className="secondary" type="button" aria-expanded={showSettings} aria-controls="import-settings" onClick={() => setSettingsOpen(!showSettings)}>
              {showSettings ? "Masquer les paramètres" : "Afficher les paramètres"} <Icon name={showSettings ? "chevronUp" : "chevronDown"} /></button>}
          </div>
          <input ref={file} type="file" accept=".txt,text/plain" hidden onChange={e => void readDeck(e.currentTarget)} />
        </div>
        {showSettings && <form id="import-settings" onSubmit={start}><fieldset className="mode"><legend>Source du deck</legend><label><input type="radio" checked={kind === "text"} onChange={() => setKind("text")} /> Decklist à coller</label><label><input type="radio" checked={kind === "url"} onChange={() => setKind("url")} /> Lien public</label></fieldset>
          <label className="field-label" htmlFor="source">{kind === "text" ? "Decklist" : "URL Moxfield, Archidekt ou EDHREC"}</label>{kind === "text" ? <textarea id="source" value={source} onChange={e => setSource(e.target.value)} placeholder={'1 Sol Ring\n1 Forest\n//Commander\n1 Nom du commandant'} rows={5} required /> : <input id="source" type="url" value={source} onChange={e => setSource(e.target.value)} placeholder="https://…" required />}
          <div className="form-footer"><fieldset className="options"><legend>Recherche</legend><label><input type="checkbox" checked={fr} onChange={e => setFr(e.target.checked)} /> Français</label><label><input type="checkbox" checked={en} onChange={e => setEn(e.target.checked)} /> Anglais</label><label><input type="checkbox" checked={tokens} onChange={e => setTokens(e.target.checked)} /> Tokens associés</label></fieldset><button className="primary" disabled={!!busy || !!pendingAction}>{job ? "Préparer un nouveau deck" : "Préparer les visuels"} <span aria-hidden="true">→</span></button></div>
          {job && <p className="form-note">Une nouvelle préparation remplace le deck affiché. Il reste récupérable dans la gestion des decks s’il a été enregistré.</p>}
        </form>}
        {pendingAction && <Activity>{pendingAction}</Activity>}
        {error && !adding && !customOpen && <p role="alert" className="error">{error}</p>}
      </section>
      {job && <PreparationProgress job={job} onStop={() => void stop()} />}
      {job && ["cancelled", "failed"].includes(job.status) && <p className="recovery-actions">
        {requests[job.job_id] && <button className="primary" disabled={!!pendingAction || addingBusy} title="Même liste ; les éditions déjà choisies sont conservées." onClick={() => void resume()}>Reprendre la préparation</button>}
        <button className="secondary" disabled={addingBusy || !!pendingAction} onClick={()=>void saveCheckpoint()}>{addingBusy ? <Activity>Enregistrement…</Activity> : "Enregistrer la préparation interrompue"}</button>
        {recover && <button className="secondary" onClick={() => {setJob(recover); setRecover(null);}}>Reprendre le deck précédent</button>}</p>}
      {job && (job.entries.length > 0 || !!job.pending?.length || complete) && <section className="deck-panel" aria-labelledby="deck-title">
        <header className="deck-header">
          <div className="deck-header-text"><span className="eyebrow">PRÉPARATION</span><h2 id="deck-title">Vos cartes</h2>
            {job.entries.length > 0 && <p className="deck-summary">{summary}</p>}</div>
          {complete && <div className="deck-header-actions">
            <button className="secondary" type="button" onClick={() => { setAdding(!adding); setCustomOpen(false); }} aria-expanded={adding}>+ Ajouter des cartes</button>
            <button className="secondary" type="button" onClick={() => { setCustomOpen(!customOpen); setAdding(false); }} aria-expanded={customOpen}>+ Carte personnalisée</button>
            {job.entries.length > 0 && <SaveDeckPanel key={job.job_id} jobId={job.job_id} entries={job.entries} onSaved={()=>setLibraryRevision(v=>v+1)} settings={printSettings} />}
          </div>}
        </header>
        {complete && (adding || customOpen) && <div className="add-cards">
          {error && <p role="alert" className="error">{error}</p>}
          {customOpen && <form onSubmit={addCustom} aria-label="Carte personnalisée"><div className="add-grid"><div><label htmlFor="custom-name">Nom de la carte</label><input id="custom-name" value={customName} onChange={event => setCustomName(event.target.value)} required maxLength={200} /></div><div><label htmlFor="custom-type">Type</label><select id="custom-type" value={customType} onChange={event => setCustomType(event.target.value)}>{["Créature","Planeswalker","Bataille","Éphémère","Rituel","Artefact","Enchantement","Terrain","Parenté","Plan","Phénomène","Stratagème","Conspiration","Donjon","Avant-garde","Token"].map(type => <option key={type}>{type}</option>)}</select></div><div><label htmlFor="custom-quantity">Quantité</label><input id="custom-quantity" type="number" min="1" max="500" required value={customQuantity} onChange={event => setCustomQuantity(Number(event.target.value))} /></div></div><label htmlFor="custom-image">Image personnalisée</label><input id="custom-image" type="file" accept="image/png,image/jpeg,image/webp" required onChange={event => setCustomImage(event.target.files?.[0] || null)} /><p>Image conseillée : 750 × 1 050 px minimum · 300 DPI · format vertical.</p><div className="add-actions"><button type="button" className="secondary" onClick={() => setCustomOpen(false)}>Annuler</button><button type="submit" className="primary" disabled={addingBusy}>{addingBusy ? <Activity>Ajout de la carte…</Activity> : "Ajouter la carte"}</button></div></form>}
          {adding && <form onSubmit={addCards} aria-label="Ajouter des cartes"><label htmlFor="addition">Cartes à ajouter</label><textarea id="addition" value={addition} onChange={event => setAddition(event.target.value)} rows={4} required placeholder="1 Sol Ring" /><p>Une carte par ligne. Le deck déjà préparé reste disponible en cas d’arrêt.</p><div className="add-actions"><button type="button" className="secondary" onClick={() => setAdding(false)}>Annuler</button><button type="submit" className="primary" disabled={addingBusy || (!fr && !en)}>{addingBusy ? <Activity>Ajout…</Activity> : "Préparer ces cartes"}</button></div></form>}
        </div>}
        {deckError && <p role="alert" className="error deck-error">{deckError}<button type="button" className="icon-button" aria-label="Masquer ce message" onClick={() => setDeckError("")}><Icon name="close" /></button></p>}
        {job.entries.length > 0 ? <PreparedDeck entries={job.entries} problems={job.problems} jobId={job.job_id} editable={complete} measured={measured}
          ui={deckUi} onUi={setDeckUi} onChoose={choose} onRemove={askRemove} onQuantity={changeQuantity} onSelections={select}
          onBatch={applyBatch} onMeasure={measure} onVisibleOrder={updateOrder} />
          : busy ? null : <p className="deck-placeholder">Aucune carte préparée. Ajoute des cartes ou une carte personnalisée pour continuer.</p>}
        {busy && !!job.pending?.length && <ul className="deck-pending" aria-label="Cartes en attente">
          {job.pending.map((name, i) => <li key={i + job.entries.length} title={name}>{name}</li>)}
        </ul>}
        {complete && <div className="deck-footer">
          <p role={draftProblem ? "alert" : "status"} className={draftProblem ? "error" : "draft-status"}>{!draftProblem && (settingsPending || draftStatus?.pending || !draftStatus?.saved
            ? <span className="spinner" aria-hidden="true" /> : <Icon name="check" />)}{draftText}</p>
          <button className="primary" type="button" disabled={!printable} onClick={openPrint}>Continuer vers l’impression <span aria-hidden="true">→</span></button>
        </div>}
      </section>}
    </>}
    </div>
    <div id="panel-print" role="tabpanel" aria-labelledby="tab-print" hidden={screen !== "print"}>
      {job && (screen === "print" || printSession === job) && <PrintPanel onReview={reviewPrint} jobId={job.job_id} entries={job.entries}
        onBack={() => setScreen("prepare")} settings={printSettings} onSettings={setPrintSettings} />}
    </div>
    <div id="panel-library" role="tabpanel" aria-labelledby="tab-library" hidden={screen !== "library"}>
      {screen === "library" && <LibraryPanel revision={libraryRevision} onBack={() => setScreen("prepare")}
        onOpen={(id,metadata)=>begin(waitingJob(id,"Ouverture du deck"),savedSettings(metadata))} />}
    </div>
    </main>
    {job && editingEntry && <EditionDialog initialCopy={editing?.copy} key={`${editingEntry.index}-${editingEntry.quantity}`} entry={editingEntry} jobId={job.job_id}
      measured={measured} notes={[...problemsFor(job.problems, editingEntry).map(problem => problem.message), ...(editingEntry.warning ? [editingEntry.warning] : [])]}
      filters={deckUi.editionFilters} onFilters={setEditionFilters} extension={deckUi.extension}
      previousName={previousCard?.name ?? null} nextName={nextCard?.name ?? null} canPrint={printable}
      onMeasured={remember} onDone={finishEditing} onRemove={askRemoveFromDialog} />}
    {removingEntry && removing && <RemoveDialog key={`${removing.index}-${removingEntry.quantity}`} entry={removingEntry} initialCount={removing.count}
      busy={removeBusy} error={removeError} onCancel={cancelRemove} onConfirm={count => void confirmRemove(count)} />}
  </div>;
}
const root = document.getElementById("root"); if (!root) throw new Error("Élément racine introuvable"); createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
