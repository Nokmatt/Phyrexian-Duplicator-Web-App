/// <reference types="vite/client" />
import { Activity, Visual } from "./Activity";
import { memo, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import "./deck.css";
import { ManaCost } from "./ManaCost";
import { Icon } from "./icons";
import { QualityPanel } from "./QualityPanel";
import {
  copyChoices, DEFAULT_EDITION_FILTERS, editionCaption, entryQuality, entrySection, extensionKey, extensionOptions, faceImages,
  hasTwoImages, imagesFor, keepFaceMode, LOW_DPI, manaCost, needsReview, neighbourPrinting, normalizeSearch, offeredPrintings,
  searchText, sectionHeading, sectionLabel, SECTIONS, uniformChoice,
  type CardImage, type CopyChoice, type DeckEntry, type EditionFilters, type FaceMode, type Measurements, type Printing,
  type Problem, type Quality, type SectionKey,
} from "./deckModel";

export type { CardImage, DeckEntry, Printing } from "./deckModel";

export type ReviewState = { indexes: number[] | null; saved: { query: string; section: SectionKey | null } };
export type DeckUiState = {
  query: string; section: SectionKey | null; layout: "grid" | "list"; columns: number; listColumns: number; hoverZoom: boolean;
  filtersOpen: boolean; editionFilters: EditionFilters; extension: string; review: ReviewState | null;
};
/** Desktop defaults: grid of six cards per row, hover zoom in the list. */
export const DEFAULT_DECK_UI: DeckUiState = {
  query: "", section: null, layout: "grid", columns: 6, listColumns: 2, hoverZoom: true, filtersOpen: false,
  editionFilters: DEFAULT_EDITION_FILTERS, extension: "", review: null,
};
export type SelectionChange = { index: number; choices: CopyChoice[] };
export type BatchResult = { applied: number; failed: { index: number; name: string; detail: string }[] };

type Props = {
  entries: DeckEntry[]; problems: Problem[]; jobId: string; editable: boolean; measured: Measurements;
  ui: DeckUiState; onUi: (update: (current: DeckUiState) => DeckUiState) => void;
  onChoose: (entry: DeckEntry, trigger: HTMLElement | null) => void;
  /** Asks how many copies to remove; ``count`` preselects a number, such as every copy after typing 0. */
  onRemove: (entry: DeckEntry, trigger: HTMLElement | null, count?: number) => void;
  onQuantity: (entry: DeckEntry, quantity: number) => Promise<boolean>;
  onSelections: (entry: DeckEntry, choices: CopyChoice[]) => Promise<boolean>;
  onBatch: (changes: SelectionChange[]) => Promise<BatchResult | null>;
  onMeasure: (entry: DeckEntry, printing: Printing, signal: AbortSignal) => Promise<CardImage[] | null>;
  onVisibleOrder: (indexes: number[]) => void;
};

const COLUMN_CHOICES = [3, 4, 5, 6, 7, 8];
const TILE_MIN_WIDTH = 150;
const GAP = 12;
const CHUNK_SIZE = 24;
const LIST_ROW_HEIGHT = 48;
const LIST_MIN_WIDTH = 380;
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

/** Faces shown for the card: the common choice, or the first copy's when the copies differ. */
function shownChoice(entry: DeckEntry): CopyChoice | null {
  return uniformChoice(entry) ?? copyChoices(entry)[0] ?? null;
}
function shownImages(entry: DeckEntry, measured: Measurements): CardImage[] {
  const choice = shownChoice(entry);
  return choice ? faceImages(imagesFor(entry, choice.printing_id, measured), choice.face_mode) : [];
}

/** Unmount offscreen cards while retaining measured space and a keyboard entry point. */
function VirtualChunk({ children, count, mode, estimate, indexes }: { children: ReactNode; count: number; mode: "grid" | "list"; estimate: number; indexes: string }) {
  const node = useRef<HTMLDivElement>(null);
  const measured = useRef(0);
  const visible = useRef(false);
  const focusRequested = useRef(false);
  const [mounted, setMounted] = useState(false);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const element = node.current;
    if (!element) return;
    if (typeof IntersectionObserver !== "function") { setMounted(true); return; }
    const observer = new IntersectionObserver(([record]) => {
      visible.current = record.isIntersecting;
      if (record.isIntersecting) {
        if (element.querySelector(".deck-chunk-placeholder button") === document.activeElement) focusRequested.current = true;
        setMounted(true);
      }
      else if (!element.contains(document.activeElement) && !document.querySelector("dialog[open]")) {
        if (measured.current) setHeight(measured.current);
        setMounted(false);
      }
    }, { rootMargin: "1000px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const element = node.current;
    if (!element || !mounted) return;
    const record = () => { const size = element.getBoundingClientRect().height; if (size > 0) measured.current = size; };
    record();
    if (focusRequested.current) {
      focusRequested.current = false;
      element.querySelector<HTMLElement>(".deck-card-image")?.focus();
    }
    if (!("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(record);
    observer.observe(element);
    return () => observer.disconnect();
  }, [mounted, mode, count]);
  // A layout change invalidates the measured height of an unmounted chunk.
  useEffect(() => { measured.current = 0; setHeight(0); }, [mode, estimate]);
  return <div ref={node} className="deck-virtual-chunk" data-entries={indexes} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget) && !visible.current && !document.querySelector("dialog[open]")) {
      if (measured.current) setHeight(measured.current); setMounted(false);
    }
  }}>{mounted ? <div className={`deck-cards ${mode}`}>{children}</div> :
    <div className="deck-chunk-placeholder" style={{ height: height || estimate }}>
      <button type="button" onClick={() => { focusRequested.current = true; setMounted(true); }}>
        Afficher {plural(count, "carte")}
      </button>
    </div>}</div>;
}

function DpiCapsule({ quality }: { quality: Quality }) {
  if (quality.unavailable) return <span className="dpi-capsule is-missing" title="Résolution indisponible pour au moins un visuel à imprimer.">
    DPI ?<span className="sr-only"> · visuel indisponible</span></span>;
  const dpi = Math.round(quality.dpi!);
  if (quality.low) return <span className="dpi-capsule is-low" title={`Résolution inférieure au seuil de ${LOW_DPI} DPI.`}>
    <Icon name="warning" size={12} />{dpi} DPI<span className="sr-only"> · à vérifier</span></span>;
  return <span className="dpi-capsule" title="Résolution la plus faible parmi les visuels à imprimer.">{dpi} DPI</span>;
}

type CardProps = {
  entry: DeckEntry; jobId: string; layout: "grid" | "list"; wide: boolean; editable: boolean; filters: EditionFilters;
  extension: string; measured: Measurements; notes?: string[];
  onChoose: Props["onChoose"]; onRemove: Props["onRemove"]; onQuantity: Props["onQuantity"]; onSelections: Props["onSelections"];
  onZoom?: (images: CardImage[], target: HTMLElement) => void; onZoomEnd?: () => void;
};

const DeckCard = memo(function DeckCard({ entry, jobId, layout, wide, editable, filters, extension, measured, notes, onChoose, onRemove, onQuantity, onSelections, onZoom, onZoomEnd }: CardProps) {
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const copies = copyChoices(entry);
  const uniform = uniformChoice(entry);
  const choice = shownChoice(entry);
  const shown = (choice && entry.candidates.find(card => card.id === choice.printing_id)) || entry.selected;
  const images = shownImages(entry, measured);
  const allImages = choice ? imagesFor(entry, choice.printing_id, measured) : undefined;
  const quality = entryQuality(entry);
  const offered = useMemo(() => offeredPrintings(entry, filters, extension, measured), [entry, filters, extension, measured]);
  const stepping = editable && uniform !== null && entry.candidates.length > 0;
  const previous = stepping ? neighbourPrinting(entry, uniform!.printing_id, -1, offered) : null;
  const next = stepping ? neighbourPrinting(entry, uniform!.printing_id, 1, offered) : null;
  const twoFaces = uniform !== null && hasTwoImages(shown, allImages);
  const mana = manaCost(entry);
  const caption = busy ? "Mise à jour…" : uniform || copies.length <= 1 ? editionCaption(shown) : `Éditions par exemplaire (${copies.length})`;
  const thumbnail = (image: CardImage) => `/api/preparations/${encodeURIComponent(jobId)}/images/${encodeURIComponent(image.asset_id)}/thumbnail`;

  async function run(task: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try { await task(); } finally { setBusy(false); }
  }
  function step(card: Printing | null) {
    if (!card || !uniform) return;
    const face = keepFaceMode(card, uniform.face_mode, measured[card.id] || entry.images_by_printing?.[card.id]);
    void run(() => onSelections(entry, copies.map(() => ({ printing_id: card.id, face_mode: face }))));
  }
  function setFaces(mode: FaceMode) {
    if (!uniform) return;
    void run(() => onSelections(entry, copies.map(copy => ({ ...copy, face_mode: mode }))));
  }
  function commitQuantity(trigger: HTMLElement) {
    const value = draft;
    setDraft(null);
    if (value === null || value.trim() === "") return;
    const parsed = Math.floor(Number(value));
    if (!Number.isFinite(parsed) || parsed === entry.quantity) return;
    if (parsed <= 0) { onRemove(entry, trigger, entry.quantity); return; }
    void run(() => onQuantity(entry, Math.min(500, parsed)));
  }
  const zoomHandlers = onZoom && images.length ? {
    onMouseEnter: (event: React.MouseEvent<HTMLElement>) => onZoom(images, event.currentTarget),
    onMouseLeave: onZoomEnd, onFocus: (event: React.FocusEvent<HTMLElement>) => onZoom(images, event.currentTarget), onBlur: onZoomEnd,
  } : {};
  const media = <button type="button" className="deck-card-image" disabled={!editable || busy}
    onClick={event => onChoose(entry, event.currentTarget)} {...zoomHandlers}
    aria-label={`${images.length ? "" : "Visuel indisponible · "}Choisir l’édition de ${entry.name}`}>
    {images.length ? images.map((image, position) => <Visual decoding="async" key={`${image.asset_id}-${position}`} loading="lazy" src={thumbnail(image)}
      width="220" height="307" alt="" />) : <span className="deck-card-missing"><Icon name="warning" size={layout === "list" ? 14 : 22} />{layout === "grid" && "Visuel indisponible"}</span>}
    {layout === "grid" && editable && <span className="deck-card-cue" aria-hidden="true"><Icon name="editions" size={14} /> Changer d’édition</span>}
  </button>;
  const editionStepper = <div className="deck-edition">
    {stepping && <button type="button" className="icon-button" aria-label={`Édition précédente de ${entry.name}`} title="Édition précédente"
      disabled={!previous || busy} onClick={() => step(previous)}><Icon name="previous" /></button>}
    {layout === "grid" && <span className="deck-edition-caption" title={caption}>{caption}</span>}
    {stepping && <button type="button" className="icon-button" aria-label={`Édition suivante de ${entry.name}`} title="Édition suivante"
      disabled={!next || busy} onClick={() => step(next)}><Icon name="next" /></button>}
  </div>;
  const meta = <>
    <DpiCapsule quality={quality} />
    {notes && notes.length > 0 && <span className="deck-card-note" title={notes.join("\n")}><Icon name="info" size={13} />
      {plural(notes.length, "note")}<span className="sr-only"> : {notes.join(" ; ")}</span></span>}
  </>;
  const actions = <div className="deck-actions">
    <div className="deck-quantity" role="group" aria-label={`Quantité de ${entry.name}`}>
      <button type="button" className="icon-button" aria-label={`Retirer un exemplaire de ${entry.name}`} title="Retirer un exemplaire"
        disabled={!editable || busy || entry.quantity <= 1} onClick={() => void run(() => onQuantity(entry, entry.quantity - 1))}><Icon name="minus" /></button>
      <input type="number" inputMode="numeric" min={0} max={500} aria-label={`Nombre d’exemplaires de ${entry.name}`} disabled={!editable || busy}
        value={draft ?? String(entry.quantity)} onChange={event => setDraft(event.target.value)}
        onBlur={event => commitQuantity(event.currentTarget)}
        onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); commitQuantity(event.currentTarget); }
          else if (event.key === "Escape" && draft !== null) { event.stopPropagation(); setDraft(null); }
        }} />
      <button type="button" className="icon-button" aria-label={`Ajouter un exemplaire de ${entry.name}`} title="Ajouter un exemplaire"
        disabled={!editable || busy || entry.quantity >= 500} onClick={() => void run(() => onQuantity(entry, entry.quantity + 1))}><Icon name="plus" /></button>
    </div>
    {layout === "grid" && <button type="button" className="icon-button deck-choose" aria-label="Choisir l’édition" disabled={!editable || busy}
      title={entry.quantity > 1 ? `Choisir l’édition par exemplaire (${entry.quantity})` : "Choisir l’édition"}
      onClick={event => onChoose(entry, event.currentTarget)}><Icon name="editions" /></button>}
    <button type="button" className="icon-button deck-remove" aria-label={`Retirer ${entry.name} de l’impression`} title="Retirer de l’impression…"
      disabled={!editable || busy} onClick={event => onRemove(entry, event.currentTarget)}><Icon name="trash" /></button>
  </div>;
  const faceSelect = twoFaces && <label className="deck-faces"><span className="sr-only">Faces à imprimer pour {entry.name}</span>
    <select value={uniform!.face_mode} disabled={!editable || busy} onChange={event => setFaces(event.target.value as FaceMode)}>
      <option value="both">Les deux faces</option><option value="face1">Face 1 uniquement</option><option value="face2">Face 2 uniquement</option>
    </select></label>;
  if (layout === "list") return <article className={`deck-card is-row${busy ? " is-busy" : ""}`} id={`deck-card-${entry.index}`}
    data-entry-index={entry.index} aria-labelledby={titleId} aria-busy={busy || undefined}>
    <div className="deck-row-art">
      {media}
      {(quality.low || quality.unavailable) && <span className="deck-row-alert" aria-hidden="true"><Icon name="warning" size={12} /></span>}
    </div>
    <div className="deck-row-main">
      <h4 id={titleId}>
        <button type="button" className="deck-row-title" disabled={!editable || busy} {...zoomHandlers}
          title={`${entry.name} — ${caption} · ${quality.dpi === null ? "DPI ?" : Math.round(quality.dpi) + " DPI"}`}
          onClick={event => {
            const selection = window.getSelection();
            if (event.detail && selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
            onChoose(entry, event.currentTarget);
          }}>
          <span>{entry.name}</span>
          <span className="deck-edition-caption">{caption}</span>
        </button>
      </h4>
      <span className="sr-only">{meta}</span>
    </div>
    {mana && <ManaCost cost={mana} />}
    {stepping && (previous || next) && editionStepper}
    {actions}
  </article>;
  return <article className={`deck-card${wide ? " is-wide" : ""}${busy ? " is-busy" : ""}`} id={`deck-card-${entry.index}`}
    data-entry-index={entry.index} aria-labelledby={titleId} aria-busy={busy || undefined}>
    <div className={`deck-card-media${images.length > 1 ? " has-faces" : ""}`}>
      {media}
      {entry.quantity > 1 && <span className="deck-card-count" aria-hidden="true">×{entry.quantity}</span>}
      <div className="deck-card-badges">{meta}</div>
    </div>
    <div className="deck-card-body">
      <div className="deck-card-title"><h4 id={titleId} title={entry.name}>{entry.name}</h4>{mana && <ManaCost cost={mana} />}</div>
      {editionStepper}
      {faceSelect}
      {actions}
    </div>
  </article>;
});

export function DeckView({ entries, problems, jobId, editable, measured, ui, onUi, onChoose, onRemove, onQuantity, onSelections, onBatch, onMeasure, onVisibleOrder }: Props) {
  const root = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const filtersButton = useRef<HTMLButtonElement>(null);
  const searchId = useId(); const panelId = useId(); const extensionId = useId();
  const [width, setWidth] = useState(1200);
  const [notice, setNotice] = useState<{ text: string; undo?: SelectionChange[] } | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);
  async function restore(entry: DeckEntry) {
    setRestoring(entry.index);
    try { await onQuantity(entry, 1); } finally { setRestoring(null); }
  }
  const [applying, setApplying] = useState(false);
  const [zoom, setZoom] = useState<{ images: CardImage[]; top: number; left: number } | null>(null);
  const deferredQuery = useDeferredValue(ui.query);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => {
      if (element.clientWidth) setWidth(element.clientWidth);
      element.style.setProperty("--deck-toolbar-height", `${Math.round(toolbar.current?.getBoundingClientRect().height || 0)}px`);
    };
    measure();
    if (!("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (toolbar.current) observer.observe(toolbar.current);
    return () => observer.disconnect();
  }, []);

  // A tile never gets narrower than TILE_MIN_WIDTH: only the counts that fit are offered.
  const fitting = Math.max(1, Math.floor((width + GAP) / (TILE_MIN_WIDTH + GAP)));
  const listFitting = Math.max(1, Math.floor((width + GAP) / (LIST_MIN_WIDTH + GAP)));
  const columns = ui.layout === "grid" ? Math.min(ui.columns, fitting) : Math.min(ui.listColumns, listFitting);
  const columnChoices = COLUMN_CHOICES.filter(count => count <= fitting);
  const active = useMemo(() => entries.filter(entry => entry.quantity > 0), [entries]);
  const removed = useMemo(() => entries.filter(entry => entry.quantity <= 0), [entries]);
  const sections = useMemo(() => new Map(entries.map(entry => [entry.index, entrySection(entry)])), [entries]);
  const names = useMemo(() => new Map(entries.map(entry => [entry.index, searchText(entry)])), [entries]);
  const notes = useMemo(() => {
    const result = new Map<string, string[]>();
    for (const problem of problems) if (problem.entry_name) result.set(problem.entry_name, [...(result.get(problem.entry_name) || []), problem.message]);
    for (const entry of entries) if (entry.warning) result.set(entry.name, [...(result.get(entry.name) || []), entry.warning]);
    return result;
  }, [problems, entries]);
  const reviewCount = useMemo(() => active.filter(needsReview).length, [active]);
  const reviewSet = useMemo(() => ui.review ? new Set(ui.review.indexes ?? active.filter(needsReview).map(entry => entry.index)) : null, [ui.review, active]);
  const needle = normalizeSearch(deferredQuery);
  const groups = useMemo(() => {
    const result = new Map<SectionKey, DeckEntry[]>();
    for (const entry of active) {
      const key = sections.get(entry.index)!;
      if (reviewSet && !reviewSet.has(entry.index)) continue;
      if (ui.section && ui.section !== key) continue;
      if (needle && !names.get(entry.index)!.includes(needle)) continue;
      const group = result.get(key);
      if (group) group.push(entry); else result.set(key, [entry]);
    }
    return SECTIONS.filter(section => result.has(section.key)).map(section => ({ key: section.key, entries: result.get(section.key)! }));
  }, [active, sections, names, reviewSet, ui.section, needle]);
  const chips = useMemo(() => SECTIONS.map(section => ({ key: section.key, count: active.filter(entry => sections.get(entry.index) === section.key)
    .reduce((sum, entry) => sum + entry.quantity, 0) })).filter(chip => chip.count > 0), [active, sections]);
  const extensions = useMemo(() => extensionOptions(active), [active]);
  const order = useMemo(() => groups.flatMap(group => group.entries.map(entry => entry.index)), [groups]);
  useEffect(() => onVisibleOrder(order), [order, onVisibleOrder]);

  const update = useCallback((patch: Partial<DeckUiState>) => onUi(current => ({ ...current, ...patch })), [onUi]);
  const setFilters = (patch: Partial<EditionFilters>) => onUi(current => ({ ...current, editionFilters: { ...current.editionFilters, ...patch } }));
  const reviewScroll = useRef(false);
  const startReview = useCallback((indexes: number[] | null) => {
    setNotice(null);
    reviewScroll.current = true;
    onUi(current => ({ ...current, query: "", section: null, review: { indexes, saved: current.review?.saved ?? { query: current.query, section: current.section } } }));
  }, [onUi]);
  // Scroll once the review is drawn: before it, the browser would keep the old cards in place and hide its banner.
  useLayoutEffect(() => {
    if (!reviewScroll.current) return;
    reviewScroll.current = false;
    root.current?.scrollIntoView({ block: "start" });
  }, [ui.review]);
  const leaveReview = useCallback(() => onUi(current => current.review
    ? { ...current, query: current.review.saved.query, section: current.review.saved.section, review: null } : current), [onUi]);
  // Every visual to check is fixed: the review ends and the previous filters come back.
  useEffect(() => {
    if (ui.review && ui.review.indexes === null && reviewCount === 0) {
      leaveReview();
      setNotice({ text: "Tous les visuels à vérifier sont corrigés. Vos filtres sont restaurés." });
    }
  }, [ui.review, reviewCount, leaveReview]);
  // A new preparation starts outside any review.
  const lastJob = useRef(jobId);
  useEffect(() => { if (lastJob.current !== jobId) { lastJob.current = jobId; leaveReview(); setNotice(null); } }, [jobId, leaveReview]);

  const filters = ui.editionFilters;
  const languages = [filters.fr, filters.en].filter(Boolean).length;
  const filterLabels = [
    ...(filters.fullArt ? ["Full art"] : []), ...(filters.foil ? ["Foil"] : []), ...(filters.highDpi ? [`${LOW_DPI} DPI ou plus`] : []),
    ...(languages === 1 ? [`Éditions ${filters.fr ? "FR" : "EN"}`] : []),
    ...(ui.extension ? [extensions.find(option => option.key === ui.extension)?.label || "Extension"] : []),
  ];
  const filtered = Boolean(needle || ui.section || ui.review);
  const visible = order.length;
  const resultLabel = ui.review && ui.review.indexes === null && visible === 0 ? "Aucun visuel à vérifier"
    : filtered ? (visible ? `${visible} / ${active.length} visuels${ui.review ? " · Vue qualité" : ""}` : "Aucun résultat")
    : `${plural(active.length, "visuel")} ${active.length > 1 ? "chargés" : "chargé"}`;

  async function applyExtension() {
    const key = ui.extension;
    if (!key) return;
    const label = extensions.find(option => option.key === key)?.label || key;
    const changes: SelectionChange[] = []; const undo: SelectionChange[] = [];
    let missing = 0;
    for (const entry of active) {
      const matches = entry.candidates.filter(card => extensionKey(card) === key);
      const copies = copyChoices(entry);
      if (!matches.length) { missing++; continue; }
      if (!copies.length) continue;
      const ids = new Set(matches.map(card => card.id));
      const fallback = entry.selected && ids.has(entry.selected.id) ? entry.selected : matches[0];
      const next = copies.map(copy => ids.has(copy.printing_id) ? copy
        : { printing_id: fallback.id, face_mode: keepFaceMode(fallback, copy.face_mode, measured[fallback.id] || entry.images_by_printing?.[fallback.id]) });
      if (next.some((copy, position) => copy.printing_id !== copies[position].printing_id || copy.face_mode !== copies[position].face_mode)) {
        changes.push({ index: entry.index, choices: next });
        undo.push({ index: entry.index, choices: copies });
      }
    }
    const absent = missing ? ` ${plural(missing, "carte")} n’${missing > 1 ? "existent" : "existe"} pas dans cette extension.` : "";
    if (!changes.length) { setNotice({ text: `Aucun changement : les cartes disponibles dans ${label} l’utilisent déjà.${absent}` }); return; }
    setApplying(true);
    const result = await onBatch(changes);
    setApplying(false);
    if (!result) return;
    const failed = new Set(result.failed.map(item => item.index));
    const failures = result.failed.length ? ` Inchangées : ${result.failed.map(item => `${item.name || "carte"} (${item.detail})`).join(", ")}.` : "";
    setNotice({ text: `${label} appliquée à ${plural(result.applied, "carte")}.${absent}${failures}`, undo: undo.filter(item => !failed.has(item.index)) });
  }
  async function undoNotice() {
    if (!notice?.undo?.length) return;
    setApplying(true);
    const result = await onBatch(notice.undo);
    setApplying(false);
    if (result) setNotice({ text: result.failed.length ? `Annulation partielle : ${result.failed.map(item => item.name).join(", ")} n’ont pas pu revenir en arrière.` : "Les éditions précédentes sont rétablies." });
  }

  const showZoom = useCallback((images: CardImage[], target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    const width = images.length > 1 ? 452 : 224; const height = 313;
    const left = rect.right + 16 + width <= window.innerWidth ? rect.right + 16 : Math.max(8, rect.left - 16 - width);
    const top = Math.min(Math.max(8, rect.top + rect.height / 2 - height / 2), Math.max(8, window.innerHeight - height - 8));
    setZoom({ images, top, left });
  }, []);
  const hideZoom = useCallback(() => setZoom(null), []);
  useEffect(() => {
    if (!zoom) return;
    const hide = () => setZoom(null);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", hide, { capture: true });
  }, [zoom]);
  const zooming = ui.layout === "list" && ui.hoverZoom;
  useEffect(() => { if (!zooming) setZoom(null); }, [zooming]);

  const tileWidth = (width - (columns - 1) * GAP) / columns;
  const style = { "--columns": columns } as CSSProperties;
  return <section className={`deck-view is-${ui.layout}`} ref={root} style={style} aria-label="Cartes du deck">
    <div className="deck-toolbar" ref={toolbar}>
      <div className="deck-toolbar-row">
        <div className="deck-search">
          <label htmlFor={searchId} className="sr-only">Rechercher une carte</label>
          <Icon name="search" />
          <input id={searchId} type="search" value={ui.query} placeholder="Rechercher une carte (nom français ou anglais)"
            onChange={event => update({ query: event.target.value })} />
          {ui.query && <button type="button" className="icon-button" aria-label="Effacer la recherche" title="Effacer la recherche"
            onClick={() => update({ query: "" })}><Icon name="close" /></button>}
        </div>
        <span className="deck-results" aria-live="polite">{resultLabel}</span>
        <div className="deck-toolbar-controls">
          <button ref={filtersButton} type="button" className={`toolbar-button${filterLabels.length ? " has-filters" : ""}`}
            aria-expanded={ui.filtersOpen} aria-controls={panelId} onClick={() => update({ filtersOpen: !ui.filtersOpen })}
            title={filterLabels.join(" · ") || undefined}>
            <Icon name="filter" /> Filtres{filterLabels.length ? ` (${filterLabels.length})` : ""}
          </button>
          <div className="segmented" role="group" aria-label="Affichage">
            <button type="button" aria-pressed={ui.layout === "grid"} onClick={() => update({ layout: "grid" })}><Icon name="grid" />Grille</button>
            <button type="button" aria-pressed={ui.layout === "list"} onClick={() => update({ layout: "list" })}><Icon name="list" />Liste</button>
          </div>
          {ui.layout === "grid" ? columnChoices.length > 1 && <div className="segmented deck-columns" role="group" aria-label="Cartes par ligne">
            <span className="segmented-label" aria-hidden="true">Par ligne</span>
            {columnChoices.map(count => <button key={count} type="button" aria-pressed={columns === count}
              aria-label={`${count} cartes par ligne`} onClick={() => update({ columns: count })}>{count}</button>)}
          </div> : <><div className="segmented deck-columns" role="group" aria-label="Colonnes de la liste">
            <span className="segmented-label" aria-hidden="true">Colonnes</span>
            {[2, 3].map(count => <button key={count} type="button" disabled={count > listFitting} aria-pressed={columns === count}
              aria-label={`${count} colonnes`} onClick={() => update({ listColumns: count })}>{count}</button>)}
          </div><label className="deck-zoom-toggle"><input type="checkbox" checked={ui.hoverZoom}
            onChange={event => update({ hoverZoom: event.target.checked })} /> Agrandir au survol</label></>}
        </div>
      </div>
      {!ui.filtersOpen && filterLabels.length > 0 && <p className="deck-filter-summary">Éditions proposées : {filterLabels.join(" · ")}</p>}
      {ui.filtersOpen && <div id={panelId} className="deck-filter-panel" onKeyDown={event => {
        if (event.key === "Escape") { event.stopPropagation(); update({ filtersOpen: false }); filtersButton.current?.focus(); }
      }}>
        <fieldset><legend>Éditions proposées</legend>
          <label><input type="checkbox" checked={filters.fullArt} onChange={event => setFilters({ fullArt: event.target.checked })} /> Full art</label>
          <label><input type="checkbox" checked={filters.foil} onChange={event => setFilters({ foil: event.target.checked })} /> Foil</label>
          <label><input type="checkbox" checked={filters.highDpi} onChange={event => setFilters({ highDpi: event.target.checked })} /> {LOW_DPI} DPI ou plus</label>
        </fieldset>
        <fieldset><legend>Langues des éditions</legend>
          <label><input type="checkbox" checked={filters.fr} onChange={event => setFilters({ fr: event.target.checked })} /> FR</label>
          <label><input type="checkbox" checked={filters.en} onChange={event => setFilters({ en: event.target.checked })} /> EN</label>
        </fieldset>
        <div className="deck-extension">
          <label htmlFor={extensionId}>Extension</label>
          <select id={extensionId} value={ui.extension} onChange={event => update({ extension: event.target.value })}>
            <option value="">Toutes les extensions</option>
            {extensions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
          <button type="button" className="secondary small" disabled={!ui.extension || !editable || applying} onClick={() => void applyExtension()}>
            {applying ? <Activity>Application…</Activity> : "Appliquer à tout le deck"}</button>
        </div>
        <p className="deck-filter-help">Ces filtres règlent les éditions proposées par les flèches ‹ › et par la fenêtre d’édition, sans modifier vos choix. « Appliquer à tout le deck » remplace l’édition des cartes disponibles dans l’extension choisie. Le filtre DPI garde les éditions pas encore mesurées. Aucune langue cochée propose toutes les langues.</p>
        {filterLabels.length > 0 && <button type="button" className="secondary small" onClick={() => update({ editionFilters: DEFAULT_EDITION_FILTERS, extension: "" })}>Réinitialiser les filtres</button>}
      </div>}
      {!ui.review && chips.length > 1 && <div className="deck-chips" role="group" aria-label="Filtrer par type">
        <button type="button" aria-pressed={!ui.section} onClick={() => update({ section: null })}>Tout afficher</button>
        {chips.map(chip => <button key={chip.key} type="button" aria-pressed={ui.section === chip.key}
          onClick={() => update({ section: ui.section === chip.key ? null : chip.key })}>
          {sectionLabel(chip.key)} <span className="deck-chip-count">{chip.count}</span></button>)}
      </div>}
    </div>

    {notice && <div className="deck-notice" role="status">
      <p>{notice.text}</p>
      {notice.undo && notice.undo.length > 0 && <button type="button" className="secondary small" disabled={applying} onClick={() => void undoNotice()}>Annuler</button>}
      <button type="button" className="icon-button" aria-label="Masquer ce message" onClick={() => setNotice(null)}><Icon name="close" /></button>
    </div>}

    {ui.review ? <div className="deck-review-banner" role="status">
      <p><strong>Vue qualité.</strong> {ui.review.indexes === null ? `Visuels absents ou inférieurs à ${LOW_DPI} DPI.` : "Carte sélectionnée depuis les détails de la résolution."} Vos filtres seront restaurés en quittant cette vue.</p>
      <button type="button" className="deck-quality-return secondary small" onClick={leaveReview}>← Quitter la vue qualité et réafficher le deck</button>
    </div> : null}
    {active.length > 0 && <QualityPanel entries={active} measured={measured} editable={editable} reviewing={Boolean(ui.review)}
      onMeasure={onMeasure} onSelections={onSelections} onReview={startReview} onChoose={onChoose} />}

    {removed.length > 0 && <details className="deck-removed"><summary id="deck-removed-summary">Cartes retirées de l’impression ({removed.length})</summary>
      <ul>{removed.map(entry => <li key={entry.index}><span>{entry.name}</span>
        <button type="button" className="secondary small" onClick={() => void restore(entry)} disabled={restoring !== null || !editable}>{restoring === entry.index ? <Activity>Restauration…</Activity> : `Réajouter ${entry.name}`}</button></li>)}</ul>
    </details>}

    {groups.length === 0 && <div className="deck-empty">
      <p>{ui.review ? "Aucun visuel à vérifier." : "Aucune carte ne correspond à cette recherche."}</p>
      {!ui.review && (ui.query || ui.section) && <button type="button" className="secondary small" onClick={() => update({ query: "", section: null })}>Effacer la recherche et le type</button>}
    </div>}

    {groups.map(group => {
      const count = group.entries.reduce((sum, entry) => sum + entry.quantity, 0);
      const headingId = `deck-section-${group.key}`;
      return <section className="deck-section" key={group.key} aria-labelledby={headingId}>
        <h3 id={headingId}>{sectionHeading(group.key, count)}</h3>
        {Array.from({ length: Math.ceil(group.entries.length / CHUNK_SIZE) }, (_, chunkIndex) => {
          const chunk = group.entries.slice(chunkIndex * CHUNK_SIZE, (chunkIndex + 1) * CHUNK_SIZE);
          const wide = new Set(ui.layout === "grid" && columns >= 2 ? chunk.filter(entry => shownImages(entry, measured).length > 1).map(entry => entry.index) : []);
          const units = chunk.length + wide.size;
          const estimate = ui.layout === "list" ? Math.ceil(chunk.length / columns) * (tileWidth < LIST_MIN_WIDTH ? 74 : LIST_ROW_HEIGHT) : Math.ceil(units / columns) * (tileWidth * 88.9 / 63.5 + 150 + GAP);
          return <VirtualChunk key={`${ui.layout}-${chunkIndex}`} count={chunk.length} mode={ui.layout} estimate={Math.round(estimate)}
            indexes={chunk.map(entry => entry.index).join(" ")}>
            {chunk.map(entry => <DeckCard key={`${entry.board}-${entry.index}`} entry={entry} jobId={jobId} layout={ui.layout}
              wide={wide.has(entry.index)} editable={editable} filters={filters} extension={ui.extension} measured={measured}
              notes={notes.get(entry.name)} onChoose={onChoose} onRemove={onRemove} onQuantity={onQuantity} onSelections={onSelections}
              onZoom={zooming ? showZoom : undefined} onZoomEnd={zooming ? hideZoom : undefined} />)}
          </VirtualChunk>;
        })}
      </section>;
    })}

    {zoom && <div className="deck-zoom" style={{ top: zoom.top, left: zoom.left }} aria-hidden="true">
      {zoom.images.map((image, position) => <Visual decoding="async" key={`${image.asset_id}-${position}`} alt=""
        src={`/api/preparations/${encodeURIComponent(jobId)}/images/${encodeURIComponent(image.asset_id)}/thumbnail`} width="224" height="313" />)}
    </div>}
  </section>;
}
