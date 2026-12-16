import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./edition.css";
import type { DeckEntry } from "./DeckView";

export type Printing = { id: string; name?: string; printed_name?: string; lang?: string; set_name?: string; set?: string; collector_number?: string; released_at?: string; full_art?: boolean; foil?: boolean; finishes?: string[]; card_faces?: unknown[]; source?: string };
export type FaceImage = { asset_id: string; dpi: number; width_px: number; height_px: number };
export type CopyChoice = { printing_id: string; face_mode: "both" | "face1" | "face2" };
export type EditionEntry = { index: number; name: string; quantity: number; candidates: Printing[]; copy_selections: CopyChoice[]; images_by_printing?: Record<string, FaceImage[]> };
type Props = { entry: DeckEntry; jobId: string; onClose: () => void; onUpdated: (snapshot: never) => void };

const label = (p: Printing) => `${p.set_name || p.set || "Édition inconnue"}${p.collector_number ? ` #${p.collector_number}` : ""} · ${(p.lang || "?").toUpperCase()}${p.source ? ` · ${p.source}` : ""}`;

function EditionTile({ printing, image, base, selected, onVisible, onChoose, onPreview }: { printing: Printing; image?: FaceImage; base: string; selected: boolean; onVisible: (id: string) => void; onChoose: (id: string) => void; onPreview: (id: string | null) => void }) {
  const element = useRef<HTMLButtonElement>(null);
  const visible = useRef(onVisible); visible.current = onVisible;
  useEffect(() => {
    const node = element.current;
    if (!node) return;
    // Without viewport observation, the paginated gallery still bounds work.
    if (typeof IntersectionObserver !== "function") {
      visible.current(printing.id);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(item => item.isIntersecting)) { visible.current(printing.id); observer.disconnect(); }
    }, { rootMargin: "100px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [printing.id]);
  return <button ref={element} type="button" className={`edition-tile ${selected ? "is-selected" : ""}`} aria-pressed={selected}
    onClick={() => onChoose(printing.id)} onMouseEnter={() => onPreview(printing.id)} onMouseLeave={() => onPreview(null)}
    onFocus={() => { onVisible(printing.id); onPreview(printing.id); }} onBlur={() => onPreview(null)}>
    <span className="edition-tile-image">{image ? <img loading="lazy" src={`${base}/images/${image.asset_id}/thumbnail`} width="120" height="168" alt="" /> : <span aria-hidden="true">Aperçu…</span>}</span>
    <span>{label(printing)}</span><small>{image?.dpi ? `${Math.round(image.dpi)} DPI` : "DPI non mesuré"}</small>
  </button>;
}

export function EditionDialog({ entry, jobId, onClose, onUpdated }: Props) {
  const detail = entry as DeckEntry & Partial<EditionEntry>;
  const [custom, setCustom] = useState<Printing[]>([]);
  const candidates = useMemo(() => [...entry.candidates as Printing[], ...custom], [entry.candidates, custom]);
  const imageInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const [choices, setChoices] = useState<CopyChoice[]>(() => Array.from({length: entry.quantity}, (_, i) => detail.copy_selections?.[i] ? { ...detail.copy_selections[i] } : { printing_id: "", face_mode: "both" as const }));
  const [active, setActive] = useState(0);
  const [images, setImages] = useState<Record<string, FaceImage[]>>(detail.images_by_printing || {});
  const [languages, setLanguages] = useState({ fr: true, en: true });
  const [fullArt, setFullArt] = useState(false);
  const [foil, setFoil] = useState(false);
  const [dpi, setDpi] = useState(false);
  const [extension, setExtension] = useState("");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const queue = useRef<{ active: number; waiting: (() => void)[]; pending: Map<string, Promise<FaceImage[]>> }>({ active: 0, waiting: [], pending: new Map() });
  const [error, setError] = useState("");
  const selected = choices[active];
  const selectedPrinting = candidates.find(p => p.id === selected?.printing_id);
  const base = `/api/preparations/${encodeURIComponent(jobId)}`;
  useLayoutEffect(() => {
    const modal = dialog.current;
    lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modal?.showModal();
    return () => {
      if (modal?.open) modal.close();
      if (lastFocus.current?.isConnected) lastFocus.current.focus();
    };
  }, []);
  const loadImages = useCallback((id: string): Promise<FaceImage[]> => {
    const state = queue.current;
    const pending = state.pending.get(id);
    if (pending) return pending;
    const request = new Promise<FaceImage[]>((resolve, reject) => {
      const run = () => {
        state.active++;
        fetch(`${base}/entries/${entry.index}/printings/${encodeURIComponent(id)}/images`, { method: "POST" })
          .then(async r => { if (!r.ok) throw new Error("Impossible de charger ce visuel. Réessaie plus tard."); return r.json() as Promise<{images: FaceImage[]}>; })
          .then(result => { setImages(old => ({...old, [id]: result.images})); resolve(result.images); }, reject)
          .finally(() => { state.active--; state.waiting.shift()?.(); });
      };
      if (state.active < 3) run(); else state.waiting.push(run);
    });
    state.pending.set(id, request);
    request.catch(() => { state.pending.delete(id); });
    return request;
  }, [base, entry.index]);
  const ensureVisible = useCallback((id: string) => {
    if (!images[id]) void loadImages(id).catch(() => undefined);
  }, [images, loadImages]);
  useEffect(() => {
    if (!selected?.printing_id || images[selected.printing_id]) return;
    let cancelled = false;
    setLoading(true); setError("");
    loadImages(selected.printing_id).catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Erreur de chargement."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [selected?.printing_id, loadImages]);
  const editions = useMemo(() => Array.from(new Map(candidates.map(p => [`${p.set_name || p.set || ""} · ${(p.lang || "?").toUpperCase()}`, `${p.set_name || p.set || ""} · ${(p.lang || "?").toUpperCase()}`])).values()).sort(), [candidates]);
  const filtered = useMemo(() => {
    let list = candidates.filter(p => {
      const lang = (p.lang || "").toLowerCase();
      if ((languages.fr || languages.en) && ((lang === "fr" && !languages.fr) || (lang === "en" && !languages.en))) return false;
      if (extension && `${p.set_name || p.set || ""} · ${(p.lang || "?").toUpperCase()}` !== extension) return false;
      if ((fullArt || foil) && !((fullArt && p.full_art) || (foil && (p.foil || p.finishes?.includes("foil"))))) return false;
      return true;
    });
    if (dpi) {
      // Preserve source order when a new DPI arrives, so the list does not jump.
      const eligible = list.filter(p => !images[p.id]?.length || images[p.id][0].dpi >= 200);
      if (eligible.length) list = eligible;
    }
    return list;
  }, [candidates, languages, fullArt, foil, dpi, extension, images]);
  useEffect(() => setPage(0), [languages, fullArt, foil, dpi, extension]);
  function choose(id: string) {
    setChoices(old => old.map((c, i) => i === active ? { printing_id: id, face_mode: "both" } : c));
  }
  function randomize(all: boolean) {
    if (!filtered.length) return;
    const pick = () => filtered[Math.floor(Math.random() * filtered.length)].id;
    setChoices(old => old.map((c, i) => all || i === active ? { printing_id: pick(), face_mode: "both" } : c));
  }
  async function addCustom(file: File) {
    setError(""); setLoading(true);
    try {
      const response = await fetch(`${base}/entries/${entry.index}/custom-image`, { method: "POST", body: file });
      if (!response.ok) { const result = await response.json().catch(() => ({})) as {detail?: string}; throw new Error(result.detail || "Image personnalisée impossible à importer."); }
      const result = await response.json() as FaceImage & {printing_id: string};
      setCustom(old => old.some(p => p.id === result.printing_id) ? old : [...old, {id: result.printing_id, set_name: "Visuel personnalisé", lang: "custom", source: "Personnalisé"}]);
      setImages(old => ({...old, [result.printing_id]: [result]}));
      choose(result.printing_id);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Image personnalisée impossible à importer."); }
    finally { setLoading(false); }
  }
  async function apply() {
    setSaving(true); setError("");
    try {
      const response = await fetch(`${base}/entries/${entry.index}/selections`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(choices) });
      if (!response.ok) { const result = await response.json().catch(() => ({})) as {detail?: string}; throw new Error(result.detail || "Impossible d’appliquer ces choix."); }
      onUpdated(await response.json() as never); onClose();
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Erreur lors de l’application."); }
    finally { setSaving(false); }
  }
  const count = Math.ceil(filtered.length / 30);
  const currentImages = selected ? images[selected.printing_id] || [] : [];
  const previewImages = previewId ? images[previewId] || currentImages : currentImages;
  return <dialog ref={dialog} className="edition-dialog" aria-labelledby="edition-title" onCancel={e => { e.preventDefault(); if (!saving) onClose(); }}>
    <header className="edition-header"><div><p className="edition-overline">CHOIX DU VISUEL</p><h2 id="edition-title">{entry.name}</h2><p>Choisissez une édition pour chaque exemplaire.</p></div><button type="button" className="edition-close" onClick={onClose} disabled={saving} aria-label="Fermer">×</button></header>
    <div className="edition-content">
      {entry.quantity > 1 && <nav className="edition-copies" aria-label="Exemplaires">{choices.map((choice, i) => <button key={i} type="button" aria-pressed={i === active} onClick={() => setActive(i)}><span className="edition-badge">{i + 1}</span> {label(candidates.find(p => p.id === choice.printing_id) || {id: choice.printing_id})} · {images[choice.printing_id]?.[0]?.dpi ? `${Math.round(images[choice.printing_id][0].dpi)} DPI` : "DPI non mesuré"}</button>)}</nav>}
      <section className="edition-main" aria-label="Éditions disponibles">
        <div className="edition-filters"><label><input type="checkbox" checked={languages.fr} onChange={e => setLanguages(v => ({...v, fr: e.target.checked}))}/> FR</label><label><input type="checkbox" checked={languages.en} onChange={e => setLanguages(v => ({...v, en: e.target.checked}))}/> EN</label><label><input type="checkbox" checked={fullArt} onChange={e => setFullArt(e.target.checked)}/> Full art</label><label><input type="checkbox" checked={foil} onChange={e => setFoil(e.target.checked)}/> Foil</label><label><input type="checkbox" checked={dpi} onChange={e => setDpi(e.target.checked)}/> 200 DPI ou plus</label><label>Extension <select value={extension} onChange={e => setExtension(e.target.value)}><option value="">Toutes les extensions</option>{editions.map(e => <option key={e}>{e}</option>)}</select></label></div>
        <p className="edition-hint">Visuel personnalisé : au moins 750 × 1 050 px (300 DPI), proportions 5:7.</p>{dpi && <p className="edition-hint">Les éditions dont le DPI n’a pas encore été mesuré restent disponibles.</p>}
        <p>{filtered.length} édition{filtered.length !== 1 ? "s" : ""} disponible{filtered.length !== 1 ? "s" : ""}</p>
        <div className="edition-actions"><button type="button" onClick={() => imageInput.current?.click()}>+ Visuel personnalisé</button><input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { const file = e.target.files?.[0]; if (file) void addCustom(file); e.target.value = ""; }} /><button type="button" onClick={() => randomize(false)} disabled={!filtered.length}>Visuel aléatoire</button>{choices.length > 1 && <button type="button" onClick={() => randomize(true)} disabled={!filtered.length}>Aléatoires pour tous</button>}</div>
        <div className="edition-options" role="group" aria-label="Choisir une édition">{filtered.slice(page * 30, (page + 1) * 30).map(p => <EditionTile key={p.id} printing={p} image={images[p.id]?.[0]} base={base} selected={p.id === selected?.printing_id} onVisible={ensureVisible} onChoose={choose} onPreview={setPreviewId} />)}</div>
        {count > 1 && <div className="edition-paging"><button type="button" disabled={!page} onClick={() => setPage(page - 1)}>← Précédent</button><span>Page {page + 1} / {count}</span><button type="button" disabled={page + 1 >= count} onClick={() => setPage(page + 1)}>Suivant →</button></div>}
      </section>
      <aside className="edition-preview" aria-live="polite"><h3>Exemplaire {active + 1}</h3>{selectedPrinting && <p>{label(selectedPrinting)}</p>}<div className="edition-card-preview">{previewImages.length ? previewImages.map((face, i) => <img key={face.asset_id} src={`${base}/images/${face.asset_id}/thumbnail`} alt={`Face ${i + 1} de ${entry.name}`} />) : <span>{loading ? "Chargement du visuel…" : "Aperçu indisponible"}</span>}</div>{currentImages.map((face, i) => <small key={face.asset_id}>Face {i + 1} : {Math.round(face.dpi)} DPI · {face.width_px} × {face.height_px} px</small>)}{currentImages.length > 1 && <label>Faces à imprimer <select value={selected?.face_mode} onChange={e => setChoices(old => old.map((c, i) => i === active ? {...c, face_mode: e.target.value as CopyChoice["face_mode"]} : c))}><option value="both">Les deux faces</option><option value="face1">Face 1</option><option value="face2">Face 2</option></select></label>}</aside>
    </div>
    {error && <p className="edition-error" role="alert">{error}</p>}
    <footer className="edition-footer"><button type="button" onClick={onClose} disabled={saving}>Annuler</button><button type="button" className="edition-apply" onClick={apply} disabled={saving || !choices.length || choices.some(c => !c.printing_id)}>{saving ? "Application…" : "Appliquer les choix"}</button></footer>
  </dialog>;
}
