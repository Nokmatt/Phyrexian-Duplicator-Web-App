import { Activity, Visual } from "./Activity";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import "./edition.css";
import { Icon } from "./icons";
import {
  extensionKey, extensionLabel, faceImages, hasTwoImages, isCustom, isFoil, isFullArt, keepFaceMode, LOW_DPI, neighbourPrinting,
  offeredPrintings, printDpi, scryfallSearchUrl, setCode, setName, sourceLabel,
  type CardImage, type CopyChoice, type DeckEntry, type EditionFilters, type FaceMode, type Job, type Measurements, type Printing,
} from "./deckModel";

export type EditionOutcome = "close" | "previous" | "next" | "print";
type Props = {
  initialCopy?: number;
  entry: DeckEntry; jobId: string; measured: Measurements; notes: string[];
  /** Shared with the deck, like the desktop's edition filters. */
  filters: EditionFilters; onFilters: (filters: EditionFilters) => void;
  /** The deck's extension filter, used as this window's starting extension. */
  extension: string;
  previousName: string | null; nextName: string | null; canPrint: boolean;
  onMeasured: (printingId: string, images: CardImage[]) => void;
  /** After applying (snapshot) or without change (null): close, move to a neighbour card or print. */
  onDone: (snapshot: Job | null, then: EditionOutcome) => void;
  onRemove: (entry: DeckEntry, pending: CopyChoice[] | null, trigger: HTMLElement) => void;
};

const PAGE_SIZE = 30;
const MAX_LOADS = 3;
type Loader = { active: number; waiting: (() => void)[]; pending: Map<string, Promise<CardImage[]>> };

/** Printings offered by the filters, in the deck's order; the user's own visuals always stay. */
function galleryList(entry: DeckEntry, filters: EditionFilters, extension: string, images: Measurements): Printing[] {
  const offered = new Set(offeredPrintings(entry, filters, extension, images).map(card => card.id));
  return entry.candidates.filter(card => offered.has(card.id) || isCustom(card));
}
const pageOf = (id: string | undefined, list: Printing[]) => {
  const at = id ? list.findIndex(card => card.id === id) : -1;
  return at >= 0 ? Math.floor(at / PAGE_SIZE) : 0;
};
/** Thumbnail on standard screens, the original on high-density ones: the preview stays sharp. */
function previewSources(base: string, image: CardImage, enlarged: boolean) {
  const original = `${base}/images/${encodeURIComponent(image.asset_id)}`;
  if (enlarged) return { src: original };
  return { src: `${original}/thumbnail`, srcSet: `${original}/thumbnail 300w, ${original} ${Math.max(301, image.width_px)}w`, sizes: "300px" };
}

function DpiCapsule({ images, mode = "both", loading }: { images?: CardImage[]; mode?: FaceMode; loading?: boolean }) {
  if (!images) return <span className="dpi-capsule is-pending">{loading ? "Mesure…" : "DPI non mesuré"}</span>;
  const dpi = printDpi(images, mode);
  if (dpi === null) return <span className="dpi-capsule is-missing" title="Résolution indisponible pour ce visuel.">DPI ?</span>;
  if (dpi < LOW_DPI) return <span className="dpi-capsule is-low" title={`Résolution inférieure au seuil de ${LOW_DPI} DPI.`}>
    <Icon name="warning" size={12} />{Math.round(dpi)} DPI</span>;
  return <span className="dpi-capsule">{Math.round(dpi)} DPI</span>;
}

function EditionTile({ printing, images, base, index, selected, tabbable, best, loading, onVisible, onChoose, onPreview }: {
  printing: Printing; images?: CardImage[]; base: string; index: number; selected: boolean; tabbable: boolean; best: string | null; loading: boolean;
  onVisible: (id: string) => void; onChoose: (id: string) => void; onPreview: (id: string | null) => void;
}) {
  const element = useRef<HTMLButtonElement>(null);
  const visible = useRef(onVisible); visible.current = onVisible;
  useEffect(() => {
    const node = element.current;
    if (!node || printing.gallery_image) return;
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
  }, [printing.id, printing.gallery_image]);
  const custom = isCustom(printing);
  const code = setCode(printing);
  const title = custom ? "Visuel personnalisé" : `${setName(printing)}${code && code !== setName(printing) ? ` (${code})` : ""}`;
  const details = custom ? "Personnalisé" : [printing.collector_number ? `#${printing.collector_number}` : "", (printing.lang || "?").toUpperCase(), sourceLabel(printing), printing.file_variant?.toUpperCase(), printing.image_status === "lowres" ? "Faible définition" : ""].filter(Boolean).join(" · ");
  const first = images?.[0];
  return <button ref={element} type="button" className={`edition-tile${selected ? " is-selected" : ""}`} aria-pressed={selected}
    data-printing-id={printing.id} tabIndex={tabbable ? 0 : -1}
    onClick={() => onChoose(printing.id)} onMouseEnter={() => onPreview(printing.id)} onMouseLeave={() => onPreview(null)}
    onFocus={() => { onVisible(printing.id); onPreview(printing.id); }} onBlur={() => onPreview(null)}>
    <span className="edition-tile-image">{first ? <Visual decoding="async" loading="lazy" src={`${base}/images/${encodeURIComponent(first.asset_id)}/thumbnail`} width="120" height="168" alt="" />
      : printing.gallery_image ? <Visual decoding="async" loading="lazy" src={`${base}/entries/${index}/printings/${encodeURIComponent(printing.id)}/thumbnail`} width="120" height="168" alt=""
        onError={() => { if (!images) onVisible(printing.id); }} />
      : <span aria-hidden="true">{images ? "Aperçu indisponible" : "Aperçu…"}</span>}
      {selected && <span className="edition-tile-check" aria-hidden="true"><Icon name="check" size={14} /></span>}</span>
    <span className="edition-tile-title">{title}</span>
    <span className="edition-tile-details">{details}</span>
    <span className="edition-tile-meta"><DpiCapsule images={images} loading={loading} />
      {best && <span className="edition-best">Meilleur DPI {best}</span>}
      {(isFullArt(printing) || isFoil(printing)) && <span className="edition-flags">{[isFullArt(printing) && "Full art", isFoil(printing) && "Foil"].filter(Boolean).join(" · ")}</span>}</span>
  </button>;
}

/** Desktop « Choisir l’édition » window: one edition per copy, the deck's filters, then apply and move on. */
export function EditionDialog({ initialCopy = 0, entry, jobId, measured, notes, filters, onFilters, extension: deckExtension, previousName, nextName, canPrint, onMeasured, onDone, onRemove }: Props) {
  const titleId = useId(); const extensionId = useId(); const faceId = useId(); const hintId = useId();
  const [custom, setCustom] = useState<Printing[]>([]);
  const [detail, setDetail] = useState<Printing[] | null>(null);
  const [detailError, setDetailError] = useState(false);
  const pending = entry.has_catalogue && !detail && !detailError;
  useEffect(() => {
    if (!entry.has_catalogue) return;
    const controller = new AbortController();
    fetch(`/api/preparations/${encodeURIComponent(jobId)}/entries/${entry.index}/candidates`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data = await response.json() as Printing[];
        if (!controller.signal.aborted) setDetail(data);
      }).catch(() => { if (!controller.signal.aborted) setDetailError(true); });
    return () => controller.abort();
  }, [jobId, entry.index, entry.has_catalogue]);
  const candidates = useMemo(() => {
    const source = detail ?? entry.candidates;
    return [...source, ...custom.filter(card => !source.some(known => known.id === card.id))];
  }, [detail, entry.candidates, custom]);
  const all = useMemo(() => ({ ...entry, candidates }), [entry, candidates]);
  const imageInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const gallery = useRef<HTMLDivElement>(null);
  const focusTile = useRef<string | null>(null);
  const initial = useMemo<CopyChoice[]>(() => Array.from({ length: entry.quantity }, (_, position) => {
    const own = entry.copy_selections?.[position];
    if (own) return { ...own };
    return { printing_id: entry.copy_selections?.length ? "" : entry.selected?.id || "", face_mode: "both" as FaceMode };
  }), [entry]);
  const [choices, setChoices] = useState<CopyChoice[]>(initial);
  const [active, setActive] = useState(initialCopy);
  // Known originals, the deck's extension when this card has it, and the page of the selected edition.
  const [start] = useState(() => {
    const known: Measurements = {
      ...measured,
      ...(entry.selected && entry.selected_images?.length ? { [entry.selected.id]: entry.selected_images } : {}),
      ...entry.images_by_printing,
    };
    const key = entry.candidates.some(card => extensionKey(card) === deckExtension) ? deckExtension : "";
    return { known, key, page: pageOf(initial[initialCopy]?.printing_id, galleryList(entry, filters, key, known)) };
  });
  const [images, setImages] = useState<Measurements>(start.known);
  const [extension, setExtension] = useState(start.key);
  const [page, setPage] = useState(start.page);
  const [loadingIds, setLoadingIds] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [zoom, setZoom] = useState<"normal" | "large" | "actual">("normal");
  const enlarged = zoom !== "normal";
  useLayoutEffect(() => {
    // When the preview moves above the copies, bring it into view even on mobile.
    dialog.current?.querySelector(".edition-card")?.scrollTo(0, 0);
    dialog.current?.querySelector(".edition-body")?.scrollTo(0, 0);
  }, [enlarged]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const loader = useRef<Loader>({ active: 0, waiting: [], pending: new Map() });
  const closed = useRef(false);
  const selected = choices[active];
  const selectedPrinting = candidates.find(card => card.id === selected?.printing_id) ?? null;
  const base = `/api/preparations/${encodeURIComponent(jobId)}`;
  const differs = (list: CopyChoice[]) => list.some((choice, position) => choice.printing_id !== initial[position]?.printing_id || choice.face_mode !== initial[position]?.face_mode);
  const filled = (list: CopyChoice[]) => list.length > 0 && list.every(choice => choice.printing_id);
  const changed = differs(choices);
  const complete = filled(choices);

  useLayoutEffect(() => {
    const modal = dialog.current;
    closed.current = false;
    modal?.showModal();
    // Like the desktop window, the keyboard starts in the gallery, on the selected edition.
    const tile = modal?.querySelector<HTMLElement>(".edition-tile.is-selected") || modal?.querySelector<HTMLElement>(".edition-tile");
    tile?.focus({ preventScroll: true });
    // A wide window scrolls the gallery alone; a narrow one scrolls as a whole and keeps the copy and its preview in view.
    const scroller = gallery.current;
    if (tile && scroller && scroller.scrollHeight > scroller.clientHeight) {
      const overflow = tile.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom;
      if (overflow > 0) scroller.scrollTop += overflow + 4;
    }
    return () => { closed.current = true; if (modal?.open) modal.close(); };
  }, []);
  useLayoutEffect(() => {
    if (pending || !entry.has_catalogue) return;
    const active = dialog.current?.querySelector<HTMLButtonElement>(".edition-tile.is-selected");
    if (active && dialog.current?.querySelector(".edition-close") === document.activeElement) {
      active.focus({ preventScroll: true });
      active.scrollIntoView({ block: "nearest" });
    }
  }, [pending, entry.has_catalogue]);

  const loadImages = useCallback((id: string): Promise<CardImage[]> => {
    const state = loader.current;
    const pending = state.pending.get(id);
    if (pending) return pending;
    if (!closed.current) setLoadingIds(current => new Set(current).add(id));
    const request = new Promise<CardImage[]>((resolve, reject) => {
      const run = () => {
        state.active++;

        fetch(`${base}/entries/${entry.index}/printings/${encodeURIComponent(id)}/images`, { method: "POST" })
          .then(async response => {
            if (!response.ok) throw new Error("Impossible de charger ce visuel. Réessaie plus tard.");
            return response.json() as Promise<{ images: CardImage[] }>;
          })
          .then(result => {
            const loaded = result.images || [];
            if (!closed.current) setImages(current => ({ ...current, [id]: loaded }));
            onMeasured(id, loaded);
            resolve(loaded);
          }, reject)
          .finally(() => {
            state.active--;
            if (!closed.current) setLoadingIds(current => { const next = new Set(current); next.delete(id); return next; });
            state.waiting.shift()?.();
          });
      };
      if (state.active < MAX_LOADS) run(); else state.waiting.push(run);
    });
    state.pending.set(id, request);
    request.catch(() => { state.pending.delete(id); });
    return request;
  }, [base, entry.index, onMeasured]);
  const ensureVisible = useCallback((id: string) => {
    if (!images[id]) void loadImages(id).catch(() => undefined);
  }, [images, loadImages]);
  // The preview needs the active copy's originals: their size gives the DPI.
  useEffect(() => {
    const id = selected?.printing_id;
    if (!id || images[id]) return;
    let cancelled = false;
    setError("");
    loadImages(id).catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Erreur de chargement."); });
    return () => { cancelled = true; };
  }, [selected?.printing_id, images, loadImages]);

  useEffect(() => {
    if (!previewId || images[previewId]) return;
    const timer = window.setTimeout(() => ensureVisible(previewId), 150);
    return () => window.clearTimeout(timer);
  }, [previewId, images, ensureVisible]);

  const filtered = useMemo(() => galleryList(all, filters, extension, images), [all, filters, extension, images]);
  const extensions = useMemo(() => {
    const options = new Map<string, string>();
    for (const card of candidates) { const key = extensionKey(card); if (key && !options.has(key)) options.set(key, extensionLabel(card)); }
    return [...options].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, "fr"));
  }, [candidates]);
  const best = useMemo(() => {
    const result: Record<string, { id: string; dpi: number }> = {};
    for (const card of filtered) {
      const language = (card.lang || "").toLocaleLowerCase();
      if (language !== "fr" && language !== "en") continue;
      const dpi = printDpi(images[card.id]);
      if (dpi !== null && (!result[language] || dpi > result[language].dpi)) result[language] = { id: card.id, dpi };
    }
    return new Map(Object.entries(result).map(([language, item]) => [item.id, language.toUpperCase()]));
  }, [filtered, images]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const showPageOf = useCallback((id: string | undefined, list: Printing[]) => setPage(pageOf(id, list)), []);
  // New filters or another copy: show the page that holds the selected edition.
  const settled = useRef(false);
  useEffect(() => {
    if (!settled.current) { settled.current = true; return; }
    showPageOf(selected?.printing_id, filtered);
  }, [filters, extension, active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (page >= pages) setPage(pages - 1); }, [page, pages]);
  useEffect(() => {
    const id = focusTile.current;
    if (!id) return;
    focusTile.current = null;
    gallery.current?.querySelector<HTMLElement>(`[data-printing-id="${CSS.escape(id)}"]`)?.focus();
  });

  /** ``list`` with the copy at ``position`` on printing ``id``, keeping its faces when the printing has two. */
  function withChoice(list: CopyChoice[], position: number, id: string): CopyChoice[] {
    const card = candidates.find(item => item.id === id);
    return list.map((choice, at) => at === position
      ? { printing_id: id, face_mode: card ? keepFaceMode(card, choice.face_mode, images[id]) : "both" } : choice);
  }
  function setChoice(position: number, id: string) { setChoices(current => withChoice(current, position, id)); }
  function choose(id: string) { setChoice(active, id); }
  function step(delta: -1 | 1) {
    const card = neighbourPrinting(all, selected?.printing_id, delta, filtered);
    if (!card) return;
    choose(card.id);
    showPageOf(card.id, filtered);
  }
  function changeExtension(key: string) {
    setExtension(key);
    if (!key) return;
    // Like the desktop, the active copy moves into the extension when it is not in it yet.
    const next = offeredPrintings(all, filters, key, images);
    if (next.length && selected && !next.some(card => card.id === selected.printing_id)) choose(next[0].id);
  }
  function applyToAll() {
    if (!selectedPrinting || !selected) return;
    // Keep this a draft until the user confirms, just like individual choices.
    setPreviewId(null);
    setChoices(current => current.map(() => ({ ...selected })));
  }
  function randomize(every: boolean) {
    const pool = filtered.filter(card => !isCustom(card));
    const list = pool.length ? pool : filtered;
    if (!list.length) return;
    const pick = () => list[Math.floor(Math.random() * list.length)].id;
    setChoices(current => current.map((choice, position) => {
      if (!every && position !== active) return choice;
      const id = pick(); const card = candidates.find(item => item.id === id)!;
      return { printing_id: id, face_mode: keepFaceMode(card, choice.face_mode, images[id]) };
    }));
  }
  function onGalleryKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-printing-id]");
    if (!tile || !filtered.length) return;
    const at = filtered.findIndex(card => card.id === tile.dataset.printingId);
    const tiles = [...(gallery.current?.querySelectorAll<HTMLElement>("[data-printing-id]") || [])];
    const columns = Math.max(1, tiles.filter(item => item.offsetTop === tiles[0]?.offsetTop).length);
    const moves: Record<string, number> = {
      ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns, PageDown: PAGE_SIZE, PageUp: -PAGE_SIZE,
      Home: -filtered.length, End: filtered.length,
    };
    if (!(event.key in moves) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const target = Math.min(filtered.length - 1, Math.max(0, at + moves[event.key]));
    const card = filtered[target];
    focusTile.current = card.id;
    choose(card.id);
    setPage(Math.floor(target / PAGE_SIZE));
  }
  async function addCustom(file: File) {
    setError(""); setUploading(true);
    try {
      const response = await fetch(`${base}/entries/${entry.index}/custom-image`, { method: "POST", body: file });
      if (!response.ok) { const result = await response.json().catch(() => ({})) as { detail?: string }; throw new Error(result.detail || "Image personnalisée impossible à importer."); }
      const result = await response.json() as CardImage & { printing_id: string };
      const card: Printing = { id: result.printing_id, name: entry.name, set_name: "Visuel personnalisé", lang: "custom", source: "Personnalisé", custom_asset: result.asset_id };
      const image: CardImage = { asset_id: result.asset_id, dpi: result.dpi, width_px: result.width_px, height_px: result.height_px, face_index: 0, format: result.format };
      setCustom(current => current.some(item => item.id === card.id) ? current : [...current, card]);
      setImages(current => ({ ...current, [card.id]: [image] }));
      onMeasured(card.id, [image]);
      setChoices(current => current.map((choice, position) => position === active ? { printing_id: card.id, face_mode: "both" } : choice));
      focusTile.current = card.id;
      showPageOf(card.id, [...filtered.filter(item => item.id !== card.id), card]);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Image personnalisée impossible à importer."); }
    finally { setUploading(false); }
  }
  async function finish(then: EditionOutcome, list: CopyChoice[] = choices) {
    if (saving || uploading) return;
    if (!differs(list)) { onDone(null, then); return; }
    if (!filled(list)) { setError("Choisis une édition pour chaque exemplaire avant d’appliquer."); return; }
    setSaving(true); setError("");
    try {
      const response = await fetch(`${base}/entries/${entry.index}/selections`, { method: "PUT", headers: { "Content-Type": "application/json", "X-Deck-Changes": "1" }, body: JSON.stringify(list) });
      if (!response.ok) { const result = await response.json().catch(() => ({})) as { detail?: string }; throw new Error(result.detail || "Impossible d’appliquer ces choix."); }
      const snapshot = await response.json() as Job;
      setSaving(false);
      onDone(snapshot, then);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Erreur lors de l’application.");
      setSaving(false);
    }
  }
  function onKeyDown(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Enter" || event.defaultPrevented || event.altKey || event.shiftKey) return;
    const target = event.target as HTMLElement;
    if (event.ctrlKey || event.metaKey) {
      // Ctrl+Entrée: apply and move to the next card, when there is one.
      event.preventDefault();
      if (nextName !== null) void finish("next");
      return;
    }
    // In the gallery, Enter applies the focused edition: the desktop window starts there too.
    const tile = target.closest<HTMLElement>(".edition-tile");
    if (tile?.dataset.printingId) {
      event.preventDefault();
      const id = tile.dataset.printingId;
      void finish("close", selected?.printing_id === id ? choices : withChoice(choices, active, id));
      return;
    }
    // Enter presses any other button or link; elsewhere it applies, as on the desktop.
    if (target.closest("button, a, select, textarea, input[type=file]")) return;
    event.preventDefault();
    if (complete || !changed) void finish("close");
  }

  const pageCards = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  // One tile in the tab order: the selected edition, else the page's first.
  const tabbableId = pageCards.some(card => card.id === selected?.printing_id) ? selected!.printing_id : pageCards[0]?.id;
  const shownId = previewId ?? selected?.printing_id;
  const shownImages = shownId ? images[shownId] : undefined;
  const hovering = previewId !== null && previewId !== selected?.printing_id;
  const previewFaces = faceImages(shownImages, hovering ? "both" : selected?.face_mode ?? "both");
  const currentImages = selected ? images[selected.printing_id] : undefined;
  const twoFaces = hasTwoImages(selectedPrinting, currentImages);
  const previousEdition = selected ? neighbourPrinting(all, selected.printing_id, -1, filtered) : null;
  const nextEdition = selected ? neighbourPrinting(all, selected.printing_id, 1, filtered) : null;
  const caption = (card: Printing | null) => !card ? "Aucune édition choisie"
    : isCustom(card) ? "Visuel personnalisé" : `${setName(card)}${card.collector_number ? ` #${card.collector_number}` : ""} · ${(card.lang || "?").toUpperCase()}`;
  const several = entry.quantity > 1;
  const busy = saving || uploading;
  return <dialog ref={dialog} className="edition-dialog" data-zoom={zoom} aria-labelledby={titleId} aria-describedby={hintId}
    onCancel={event => { event.preventDefault(); if (!saving) onDone(null, "close"); }} onKeyDown={onKeyDown}>
    <header className="edition-header">
      <div><p className="edition-overline">CHOIX DU VISUEL</p>
        <h2 id={titleId}>{several ? "Éditions par exemplaire" : "Choisir l’édition"} — {entry.name}</h2>
        <p id={hintId} className="edition-subtitle">{several ? `${entry.quantity} exemplaires : chacun peut avoir sa propre édition.` : "Choisis l’édition à imprimer."} Entrée applique, Échap annule.</p>
      </div>
      <div className="edition-window-actions">
        {enlarged && <button type="button" className="secondary small" aria-pressed={zoom === "actual"}
          aria-label="Afficher à 100 %" title="Afficher à 100 % · un pixel de l’image par pixel CSS"
          onClick={() => setZoom(zoom === "actual" ? "large" : "actual")}>100 %</button>}
        <button type="button" className="secondary small" aria-pressed={enlarged}
          aria-label={enlarged ? "Réduire l’aperçu" : "Agrandir l’aperçu"}
          onClick={() => setZoom(enlarged ? "normal" : "large")}>
          <Icon name={enlarged ? "collapse" : "expand"} /><span>{enlarged ? "Réduire" : "Agrandir"}</span>
        </button>
        <button type="button" className="edition-close icon-button" onClick={() => onDone(null, "close")} disabled={saving} aria-label="Fermer" title="Fermer sans appliquer"><Icon name="close" size={20} /></button>
      </div>
    </header>
    <div className="edition-body">
      <section className="edition-card" aria-label="Exemplaire sélectionné">
        {several && <nav className="edition-copies" aria-label="Exemplaires">{choices.map((choice, position) => {
          const card = candidates.find(item => item.id === choice.printing_id) ?? null;
          return <button key={position} type="button" aria-pressed={position === active} onClick={() => setActive(position)}>
            <span className="edition-badge">{position + 1}</span>
            <span className="edition-copy-text">{card ? (isCustom(card) ? "Personnalisé" : `${setCode(card) || setName(card)}${card.collector_number ? ` #${card.collector_number}` : ""} · ${(card.lang || "?").toUpperCase()}`) : "À choisir"}</span>
            <DpiCapsule images={choice.printing_id ? images[choice.printing_id] : undefined} mode={choice.face_mode} loading={loadingIds.has(choice.printing_id)} />
          </button>;
        })}</nav>}
        <div className="edition-preview" aria-live="polite" tabIndex={zoom === "actual" ? 0 : undefined}>
          {previewFaces.length ? previewFaces.map((face, position) => <Visual decoding="async" key={`${face.asset_id}-${position}`}
            {...previewSources(base, face, enlarged)} width="300" height="420"
            alt={`${previewFaces.length > 1 ? `Face ${position + 1} de ` : ""}${entry.name}`} />)
            : <span>{shownId && loadingIds.has(shownId) ? <Activity>Chargement du visuel…</Activity> : shownId ? "Aperçu indisponible" : "Aucune édition choisie"}</span>}
          {hovering && <span className="edition-preview-tag">Aperçu</span>}
        </div>
        <p className="edition-current"><strong>{several ? `Exemplaire ${active + 1} · ` : ""}{caption(selectedPrinting)}</strong>
          {currentImages && currentImages.length > 0 && <span>{currentImages.map((face, position) => `${currentImages.length > 1 ? `Face ${position + 1} : ` : ""}${Math.round(face.dpi)} DPI · ${face.width_px.toLocaleString("fr-FR")} × ${face.height_px.toLocaleString("fr-FR")} px`).join(" — ")}</span>}</p>
        <div className="edition-card-controls">
          <div className="edition-steps">
            <button type="button" className="secondary small" onClick={() => step(-1)} disabled={!previousEdition}><Icon name="previous" /> Édition précédente</button>
            <button type="button" className="secondary small" onClick={() => step(1)} disabled={!nextEdition}>Édition suivante <Icon name="next" /></button>
          </div>
          {several && <button type="button" className="secondary small" onClick={applyToAll}
            disabled={busy || !selectedPrinting} title="Reprendre le visuel et les faces de cet exemplaire pour toute la carte">
            <Icon name="editions" /> Appliquer à tous
          </button>}
          {twoFaces && selected && <div className="edition-faces"><label htmlFor={faceId}>Faces à imprimer</label>
            <select id={faceId} value={selected.face_mode} onChange={event => { const mode = event.target.value as FaceMode; setChoices(current => current.map((choice, position) => position === active ? { ...choice, face_mode: mode } : choice)); }}>
              <option value="both">Les deux faces</option><option value="face1">Face 1 uniquement</option><option value="face2">Face 2 uniquement</option>
            </select></div>}
        </div>
        {notes.length > 0 && <ul className="edition-notes">{notes.map((note, position) => <li key={position}><Icon name="info" size={14} /> {note}</li>)}</ul>}
        <a className="edition-scryfall" href={scryfallSearchUrl(entry)} target="_blank" rel="noopener noreferrer">Chercher sur Scryfall <Icon name="external" size={14} /><span className="sr-only"> (nouvel onglet)</span></a>
      </section>
      <section className="edition-list" aria-label="Éditions disponibles">
        <div className="edition-filters">
          <fieldset><legend>Éditions</legend>
            <label><input type="checkbox" checked={filters.fullArt} onChange={event => onFilters({ ...filters, fullArt: event.target.checked })} /> Full art</label>
            <label><input type="checkbox" checked={filters.foil} onChange={event => onFilters({ ...filters, foil: event.target.checked })} /> Foil</label>
            <label><input type="checkbox" checked={filters.highDpi} onChange={event => onFilters({ ...filters, highDpi: event.target.checked })} /> {LOW_DPI} DPI ou plus</label>
          </fieldset>
          <fieldset><legend>Langues</legend>
            <label><input type="checkbox" checked={filters.fr} onChange={event => onFilters({ ...filters, fr: event.target.checked })} /> FR</label>
            <label><input type="checkbox" checked={filters.en} onChange={event => onFilters({ ...filters, en: event.target.checked })} /> EN</label>
          </fieldset>
          <div className="edition-extension"><label htmlFor={extensionId}>Extension</label>
            <select id={extensionId} value={extension} onChange={event => changeExtension(event.target.value)}>
              <option value="">Toutes les extensions</option>
              {extensions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
            </select></div>
        </div>
        {filters.highDpi && <p className="edition-hint">Les éditions dont le DPI n’a pas encore été mesuré restent proposées.</p>}
        <div className="edition-summary">
          <p>{filtered.length.toLocaleString("fr-FR")} édition{filtered.length > 1 ? "s" : ""} disponible{filtered.length > 1 ? "s" : ""}</p>
          <div className="edition-actions">
            <button type="button" className="secondary small" onClick={() => imageInput.current?.click()} disabled={busy}><Icon name="upload" /> {uploading ? <Activity>Import…</Activity> : "+ Visuel personnalisé"}</button>
            <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void addCustom(file); event.target.value = ""; }} />
            <button type="button" className="secondary small" onClick={() => randomize(false)} disabled={!filtered.length}><Icon name="shuffle" /> Aléatoire</button>
            {several && <button type="button" className="secondary small" onClick={() => randomize(true)} disabled={!filtered.length}>Aléatoire pour tous</button>}
          </div>
        </div>
        <p className="edition-hint">Image conseillée : 750 × 1 050 px minimum · 300 DPI · format vertical.</p>
        {pending && <Activity>Chargement des éditions…</Activity>}
        {detailError && <p role="alert">Détails des formats indisponibles. Les éditions restent accessibles.</p>}
        <div ref={gallery} className="edition-options" role="group" aria-label="Choisir une édition" onKeyDown={onGalleryKey}>
          {!pending && pageCards.map(card => <EditionTile index={entry.index} key={card.id} printing={card} images={images[card.id]} base={base}
            selected={card.id === selected?.printing_id} tabbable={card.id === tabbableId} best={best.get(card.id) ?? null} loading={loadingIds.has(card.id)}
            onVisible={ensureVisible} onChoose={choose} onPreview={setPreviewId} />)}
          {!pageCards.length && <p className="edition-empty">Aucune édition ne correspond à ces filtres.</p>}
        </div>
        {pages > 1 && <div className="edition-paging">
          <button type="button" className="secondary small" disabled={!page} onClick={() => setPage(page - 1)}><Icon name="previous" /> Précédent</button>
          <span>Page {page + 1} / {pages}</span>
          <button type="button" className="secondary small" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Suivant <Icon name="next" /></button>
        </div>}
      </section>
    </div>
    {error && <p className="edition-error" role="alert">{error}</p>}
    <footer className="edition-footer">
      <div className="edition-footer-start">
        <button type="button" className="secondary" onClick={() => void finish("previous")} disabled={busy || previousName === null || (changed && !complete)}
          title={previousName ? `Appliquer et revenir à ${previousName}` : "Aucune carte précédente"}><Icon name="previous" /> Carte précédente</button>
        <button type="button" className="secondary danger-text" disabled={busy} aria-label="Retirer de l’impression…"
          onClick={event => onRemove(entry, changed && complete ? choices : null, event.currentTarget)}><Icon name="trash" /><span>Retirer<span className="edition-long"> de l’impression</span>…</span></button>
      </div>
      <div className="edition-footer-end">
        <button type="button" className="secondary" onClick={() => onDone(null, "close")} disabled={saving}>Annuler</button>
        <button type="button" className="primary edition-apply" onClick={() => void finish("close")} disabled={busy || !complete}>{saving ? <Activity>Application…</Activity> : "Appliquer les choix"}</button>
        {nextName !== null
          ? <button type="button" className="secondary" onClick={() => void finish("next")} disabled={busy || (changed && !complete)}
            title={`Ctrl+Entrée · carte suivante : ${nextName}`}>Appliquer et passer à la carte suivante <Icon name="next" /></button>
          : <button type="button" className="secondary" onClick={() => void finish("print")} disabled={busy || !canPrint || (changed && !complete)}>
            <Icon name="printer" /> Appliquer et passer à l’impression</button>}
      </div>
    </footer>
  </dialog>;
}
