/// <reference types="vite/client" />
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./deck.css";
import { ManaCost } from "./ManaCost";

export type Printing = { id: string; name?: string; printed_name?: string; type_line?: string; typeLine?: string; instanceType?: string; mana_cost?: string; manaCost?: string; set_name?: string; setName?: string; set?: string; collector_number?: string; lang?: string; full_art?: boolean; fullArt?: boolean; foil?: boolean; finishes?: string[] };
export type CardImage = { asset_id: string; dpi: number; width_px: number; height_px: number; face_index: number };
export type DeckEntry = { index: number; name: string; quantity: number; board: string; selected: Printing | null; candidates: Printing[]; selected_images: CardImage[]; copy_selections?: { printing_id: string; face_mode: "both" | "face1" | "face2" }[]; images_by_printing?: Record<string, CardImage[]>; warning?: string };
export type DeckViewProps = { entries: DeckEntry[]; jobId: string; onChoose: (entry: DeckEntry) => void; onRemove?: (entry: DeckEntry) => void; onQuantity?: (entry: DeckEntry, quantity: number) => void };

const kinds: [string, RegExp][] = [
  ["Créatures", /\b(creature|creature)\b/i], ["Planeswalkers", /\bplaneswalker\b/i],
  ["Batailles", /\b(battle|bataille)\b/i], ["Éphémères", /\b(instant|ephemere)\b/i],
  ["Rituels", /\b(sorcery|rituel)\b/i], ["Artefacts", /\b(artifact|artefact)\b/i],
  ["Enchantements", /\b(enchantment|enchantement)\b/i], ["Terrains", /\b(land|terrain)\b/i],
  ["Parenté", /\b(kindred|parente|tribal)\b/i], ["Plans", /\b(plane|plan)\b/i],
  ["Phénomènes", /\b(phenomenon|phenomene)\b/i], ["Stratagèmes", /\b(scheme|stratagème)\b/i],
  ["Conspirations", /\b(conspiracy|conspiration)\b/i], ["Donjons", /\b(dungeon|donjon)\b/i],
  ["Avant-gardes", /\b(vanguard|avant-garde)\b/i],
];
const order = ["Commandants", ...kinds.map(([name]) => name), "Autres cartes", "Tokens"];
const normalized = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
function category(entry: DeckEntry): string {
  if (entry.board === "commander") return "Commandants";
  if (entry.board === "token") return "Tokens";
  const card = entry.selected;
  const line = normalized(card?.type_line || card?.typeLine || card?.instanceType || "");
  if (kinds[1][1].test(line)) return "Planeswalkers";
  if (kinds[0][1].test(line)) return "Créatures";
  const recognized = kinds.map(([name, pattern]) => ({ name, index: line.search(pattern) }))
    .filter(match => match.index >= 0).sort((a, b) => a.index - b.index);
  return recognized[0]?.name || "Autres cartes";
}
/** Le plus faible DPI de toutes les faces retenues, ou null si une face manque. */
function lowestDpi(entry: DeckEntry): number | null {
  const choices = entry.copy_selections;
  if (!choices?.length || !entry.images_by_printing) {
    const faces = entry.selected_images || [];
    return faces.length ? Math.min(...faces.map(face => face.dpi)) : null;
  }
  const values: number[] = [];
  for (const choice of choices) {
    const faces = entry.images_by_printing[choice.printing_id] || [];
    const wanted = choice.face_mode === "face2" ? faces.filter(face => face.face_index === 1)
      : choice.face_mode === "face1" ? faces.filter(face => face.face_index === 0) : faces;
    if (!wanted.length || wanted.some(face => !Number.isFinite(face.dpi) || face.dpi <= 0)) return null;
    values.push(...wanted.map(face => face.dpi));
  }
  return values.length ? Math.min(...values) : null;
}
function edition(card: Printing | null): string {
  if (!card) return "Aucun visuel disponible";
  const set = card.set_name || card.setName || card.set || "Édition inconnue";
  return `${set}${card.collector_number ? ` #${card.collector_number}` : ""}${card.lang ? ` · ${card.lang.toUpperCase()}` : ""}`;
}

const CHUNK_SIZE = 24;

/** Unmount offscreen cards while retaining measured space and a keyboard entry point. */
function VirtualChunk({ children, count, mode }: { children: ReactNode; count: number; mode: "grid" | "list" }) {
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
  const estimate = mode === "list" ? count * 125 : Math.ceil(count / 3) * 500;
  return <div ref={node} className="deck-virtual-chunk" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget) && !visible.current && !document.querySelector("dialog[open]")) {
      if (measured.current) setHeight(measured.current); setMounted(false);
    }
  }}>{mounted ? <div className={`deck-cards ${mode}`}>{children}</div> :
    <div className="deck-chunk-placeholder" style={{ height: height || estimate }}>
      <button type="button" onClick={() => { focusRequested.current = true; setMounted(true); }}>
        Afficher {count} cartes
      </button>
    </div>}</div>;
}

export function DeckView({ entries, jobId, onChoose, onRemove, onQuantity }: DeckViewProps) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [qualityOnly, setQualityOnly] = useState(false);
  const [mode, setMode] = useState<"grid" | "list">("grid");
  const [active, setActive] = useState<string | null>(null);
  const [languages, setLanguages] = useState<string[]>([]);
  const [setName, setSetName] = useState("");
  const [fullArt, setFullArt] = useState(false);
  const [foil, setFoil] = useState(false);
  const [dpi, setDpi] = useState(false);
  const extensions = useMemo(() => [...new Set(entries.map(entry => {
    const card = entry.quantity > 0 ? entry.selected : null;
    return card?.set_name || card?.setName || card?.set || "";
  }).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [entries]);
  const groups = useMemo(() => {
    const result = new Map<string, DeckEntry[]>();
    const needle = qualityOnly ? "" : normalized(deferredQuery.trim());
    for (const entry of entries) {
      if (entry.quantity <= 0) continue;
      const cat = category(entry);
      const measuredDpi = lowestDpi(entry);
      if (qualityOnly && measuredDpi !== null && measuredDpi >= 200) continue;
      if (!qualityOnly && active && active !== cat) continue;
      const card = entry.selected;
      if (!qualityOnly && languages.length && !languages.includes(card?.lang || "")) continue;
      if (!qualityOnly && setName && (card?.set_name || card?.setName || card?.set || "") !== setName) continue;
      const isArt = Boolean(card?.full_art || card?.fullArt);
      const isFoil = Boolean(card?.foil || card?.finishes?.includes("foil"));
      if (!qualityOnly && (fullArt || foil) && !(fullArt && isArt) && !(foil && isFoil)) continue;
      if (!qualityOnly && dpi && (measuredDpi === null || measuredDpi < 200)) continue;
      if (needle && !normalized([entry.name, entry.selected?.name, entry.selected?.printed_name].filter(Boolean).join(" ")).includes(needle)) continue;
      const group = result.get(cat);
      if (group) group.push(entry);
      else result.set(cat, [entry]);
    }
    return result;
  }, [entries, deferredQuery, active, languages, setName, fullArt, foil, dpi, qualityOnly]);
  const qualityCount = useMemo(() => entries.filter(entry => { if (entry.quantity <= 0) return false; const measured = lowestDpi(entry); return measured === null || measured < 200; }).length, [entries]);
  const available = useMemo(() => order.filter(k => entries.some(entry => entry.quantity > 0 && category(entry) === k)), [entries]);
  return <section className="deck-view" aria-labelledby="deck-view-title">
    <div className="deck-head"><div><p className="deck-eyebrow">PRÉPARATION</p><h2 id="deck-view-title">Vos cartes</h2><p>{entries.reduce((n, e) => n + (e.board === "token" ? 0 : e.quantity), 0)} cartes · {entries.filter(e => e.board === "token").reduce((n, e) => n + e.quantity, 0)} tokens · {entries.filter(e => e.quantity > 0).length} entrées</p></div>
      <div className="deck-mode" aria-label="Affichage"><button type="button" aria-pressed={mode === "grid"} onClick={() => setMode("grid")}>Grille</button><button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>Liste</button></div></div>
    <div className="deck-quality-controls">{qualityOnly ? <button type="button" className="deck-quality-return" onClick={() => setQualityOnly(false)}>← Quitter la vue qualité et réafficher le deck</button> : qualityCount > 0 && <button type="button" className="deck-quality-show" onClick={() => setQualityOnly(true)}>Voir les visuels à vérifier ({qualityCount})</button>}
      {qualityOnly && <p role="status">Visuels absents ou inférieurs à 200 DPI. Vos filtres seront restaurés en quittant cette vue.</p>}</div>
    <label className="deck-search">Rechercher une carte<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nom français ou anglais" /></label>
    <details className="deck-extra-filters"><summary>Filtres des visuels affichés</summary><div className="deck-filter-controls">
      <fieldset><legend>Langues</legend>{["fr", "en"].map(lang => <label key={lang}><input type="checkbox" checked={languages.includes(lang)} onChange={() => setLanguages(current => current.includes(lang) ? current.filter(value => value !== lang) : [...current, lang])} />{lang.toUpperCase()}</label>)}</fieldset>
      <label>Extension <select value={setName} onChange={event => setSetName(event.target.value)}><option value="">Toutes les extensions</option>{extensions.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <fieldset><legend>Caractéristiques</legend><label><input type="checkbox" checked={fullArt} onChange={event => setFullArt(event.target.checked)} />Full art</label><label><input type="checkbox" checked={foil} onChange={event => setFoil(event.target.checked)} />Foil</label><label><input type="checkbox" checked={dpi} onChange={event => setDpi(event.target.checked)} />200 DPI ou plus</label></fieldset>
      <p>Les filtres portent sur les visuels sélectionnés et ne modifient pas vos choix. Le filtre DPI masque les images dont la résolution n’a pas encore été mesurée.</p>
    </div></details>
    <div className="deck-filter" aria-label="Filtrer par type">{available.map(kind => <button key={kind} type="button" aria-pressed={active === kind} onClick={() => setActive(active === kind ? null : kind)}>{kind}</button>)}</div>
    {entries.some(entry => entry.quantity === 0) && <details className="deck-removed"><summary>Cartes retirées de l’impression ({entries.filter(entry => entry.quantity === 0).length})</summary><ul>{entries.filter(entry => entry.quantity === 0).map(entry => <li key={entry.index}>{entry.name} {onQuantity && <button type="button" onClick={() => onQuantity(entry, 1)}>Réajouter {entry.name}</button>}</li>)}</ul></details>}
    {groups.size === 0 && <p className="deck-empty">{qualityOnly ? "Aucun visuel à vérifier." : "Aucune carte ne correspond à cette recherche."}</p>}
    {order.filter(kind => groups.has(kind)).map(kind => { const cards = groups.get(kind)!; return <section className="deck-section" key={kind}><h3>{kind === "Commandants" && cards.reduce((n, c) => n + c.quantity, 0) === 1 ? "Commandant" : kind} <span>({cards.reduce((n, c) => n + c.quantity, 0)})</span></h3>
      {Array.from({ length: Math.ceil(cards.length / CHUNK_SIZE) }, (_, group) => {
        const chunk = cards.slice(group * CHUNK_SIZE, (group + 1) * CHUNK_SIZE);
        return <VirtualChunk key={`${mode}-${group}`} count={chunk.length} mode={mode}>{chunk.map(entry => {
        const image = entry.selected_images?.[0]; const measuredDpi = lowestDpi(entry); const mana = entry.selected?.mana_cost || entry.selected?.manaCost;
        return <article className="deck-card" key={`${entry.board}-${entry.index}`}>
          <button type="button" className="deck-card-image" onClick={() => onChoose(entry)} aria-label={`${image ? "" : "Visuel indisponible · "}Choisir l’édition de ${entry.name}`}>
            {image ? <img loading="lazy" src={`/api/preparations/${jobId}/images/${image.asset_id}/thumbnail`} width="220" height="308" alt={`Visuel de ${entry.name}`} /> : <span>Visuel indisponible</span>}
          </button>
          <div className="deck-card-body"><div className="deck-card-title"><strong title={entry.name}>{entry.name}</strong>{mana && <ManaCost cost={mana} />}</div><p title={edition(entry.selected)}>{edition(entry.selected)}</p><p>{measuredDpi !== null ? `${Math.round(measuredDpi)} DPI${measuredDpi < 200 ? " · À vérifier" : ""}` : "DPI inconnu"}</p>
            <div className="deck-actions"><button type="button" onClick={() => onChoose(entry)}>Choisir l’édition</button>{onQuantity && <div className="deck-quantity"><button type="button" aria-label={`Retirer un exemplaire de ${entry.name}`} disabled={entry.quantity <= 1} onClick={() => onQuantity(entry, entry.quantity - 1)}>−</button><span aria-label={`${entry.quantity} exemplaires`}>{entry.quantity}</span><button type="button" aria-label={`Ajouter un exemplaire de ${entry.name}`} onClick={() => onQuantity(entry, entry.quantity + 1)}>+</button></div>}{onRemove && <button type="button" className="deck-remove" onClick={() => onRemove(entry)}>Retirer</button>}</div>
          </div>
        </article>;
      })}</VirtualChunk>; })}</section>; })}
  </section>;
}
