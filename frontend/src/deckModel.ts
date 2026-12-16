/** Deck data shared by the preparation screen, and the rules it reuses from the desktop app. */

export type CardFace = { name?: string; printed_name?: string; type_line?: string; mana_cost?: string; image_uris?: unknown };
export type Printing = {
  id: string; name?: string; printed_name?: string; type_line?: string; typeLine?: string; instanceType?: string;
  instanceTypeLine?: string; oracleTypeLine?: string; mana_cost?: string; manaCost?: string; set_name?: string;
  setName?: string; set?: string; collector_number?: string; lang?: string; released_at?: string; full_art?: boolean;
  gallery_image?: boolean; file_variant?: string; image_status?: string; fallback_dpi?: number;
  fullArt?: boolean; foil?: boolean; finishes?: string[]; card_faces?: CardFace[]; source?: string; custom_asset?: string;
};
export type CardImage = { asset_id: string; dpi: number; width_px: number; height_px: number; face_index?: number; format?: string };
export type FaceMode = "both" | "face1" | "face2";
export type CopyChoice = { printing_id: string; face_mode: FaceMode };
export type DeckEntry = {
  has_catalogue?: boolean; index: number; name: string; quantity: number; board: string; selected: Printing | null; candidates: Printing[];
  selected_images: CardImage[]; copy_selections?: CopyChoice[]; images_by_printing?: Record<string, CardImage[]>; warning?: string;
};
export type Problem = { code: string; message: string; entry_name: string };
export type Job = {
  job_id: string; status: string; stage: string; completed: number; total: number | null; entries: DeckEntry[];
  cursor?: number; published?: number; changed?: number[]; pending?: string[];
  counters?: { gatherer: number; scryfall: number; batches: number };
  problems: Problem[]; cancellation_requested: boolean; autosave_error?: string | null;
  /** Seconds of work measured by the server, null before the work starts. */
  elapsed_seconds?: number | null;
};
/** Measured originals by printing id, from the deck, the edition window or a variant scan. */
export type Measurements = Record<string, CardImage[]>;

export const LOW_DPI = 200;

/** Lower case, without accents or punctuation, as the desktop search compares names. */
export function normalizeSearch(value: string): string {
  return (value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").match(/[\p{L}\p{N}_]+/gu) || []).join(" ");
}

// ---------------------------------------------------------------- Sections

export type SectionKey = "commander" | "creature" | "planeswalker" | "battle" | "instant" | "sorcery" | "artifact"
  | "enchantment" | "land" | "kindred" | "plane" | "phenomenon" | "scheme" | "conspiracy" | "dungeon" | "vanguard" | "other" | "tokens";

export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "commander", label: "Commandants" }, { key: "creature", label: "Créatures" },
  { key: "planeswalker", label: "Planeswalkers" }, { key: "battle", label: "Batailles" },
  { key: "instant", label: "Éphémères" }, { key: "sorcery", label: "Rituels" },
  { key: "artifact", label: "Artefacts" }, { key: "enchantment", label: "Enchantements" },
  { key: "land", label: "Terrains" }, { key: "kindred", label: "Parenté" }, { key: "plane", label: "Plans" },
  { key: "phenomenon", label: "Phénomènes" }, { key: "scheme", label: "Machinations" },
  { key: "conspiracy", label: "Conspirations" }, { key: "dungeon", label: "Donjons" },
  { key: "vanguard", label: "Avant-garde" }, { key: "other", label: "Autres cartes" }, { key: "tokens", label: "Tokens" },
];
const SECTION_LABELS = Object.fromEntries(SECTIONS.map(section => [section.key, section.label])) as Record<SectionKey, string>;

// Same aliases and order as the desktop preview, compared without accents.
const TYPE_ALIASES: [SectionKey, string[]][] = [
  ["land", ["land", "terrain"]], ["creature", ["creature"]], ["artifact", ["artifact", "artefact"]],
  ["enchantment", ["enchantment", "enchantement"]], ["planeswalker", ["planeswalker"]], ["battle", ["battle", "bataille"]],
  ["instant", ["instant", "ephemere"]], ["sorcery", ["sorcery", "rituel"]], ["kindred", ["kindred", "tribal", "parente"]],
  ["plane", ["plane", "plan"]], ["phenomenon", ["phenomenon", "phenomene"]], ["scheme", ["scheme", "machination", "stratageme"]],
  ["conspiracy", ["conspiracy", "conspiration"]], ["dungeon", ["dungeon", "donjon"]], ["vanguard", ["vanguard", "avant-garde"]],
];
const TYPE_PATTERNS = TYPE_ALIASES.map(([key, aliases]) => [key, new RegExp(`(^|[^a-z])(${aliases.join("|")})(?![a-z])`)] as const);
const stripAccents = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");

function typeLine(card: Printing | null | undefined): string {
  if (!card) return "";
  const line = [card.type_line, card.instanceTypeLine, card.oracleTypeLine, card.typeLine, card.instanceType]
    .find(value => typeof value === "string" && value.trim()) || card.card_faces?.[0]?.type_line || "";
  return line.trim();
}

/** Planeswalker first, then Creature, then the first recognised type of the front face. */
export function cardType(card: Printing | null | undefined): SectionKey {
  let line = typeLine(card);
  if (!line) return "other";
  // A two-faced type line holds both faces, and subtypes follow a long dash, as on the desktop.
  line = stripAccents(line.split(/\s+\/\/\s+/)[0].split(/\s+[—–]\s+/)[0]);
  const found = (key: SectionKey) => TYPE_PATTERNS.find(([name]) => name === key)![1].exec(line);
  if (found("planeswalker")) return "planeswalker";
  if (found("creature")) return "creature";
  const matches = TYPE_PATTERNS.map(([key, pattern]) => ({ key, at: pattern.exec(line)?.index ?? -1 }))
    .filter(match => match.at >= 0).sort((a, b) => a.at - b.at);
  const primary = matches.filter(match => match.key !== "kindred");
  return (primary[0] || matches[0])?.key || "other";
}

export function entrySection(entry: DeckEntry): SectionKey {
  const board = normalizeSearch(entry.board || "");
  if (board === "token" || board === "tokens") return "tokens";
  if (board === "commander" || board === "commanders") return "commander";
  const own = cardType(entry.selected);
  if (own !== "other") return own;
  for (const candidate of entry.candidates || []) {
    const type = cardType(candidate);
    if (type !== "other") return type;
  }
  return "other";
}

export function sectionHeading(key: SectionKey, count: number): string {
  if (key === "commander") return `${count === 1 ? "Commandant" : "Commandants"} (${count})`;
  return `${SECTION_LABELS[key]} (${count})`;
}
export const sectionLabel = (key: SectionKey) => SECTION_LABELS[key];

/** Every known name of the card, in both languages and for each face. */
export function searchText(entry: DeckEntry): string {
  const names = new Set<string>([entry.name]);
  for (const card of [entry.selected, ...(entry.candidates || [])]) {
    if (!card) continue;
    if (card.name) names.add(card.name);
    if (card.printed_name) names.add(card.printed_name);
    for (const face of card.card_faces || []) {
      if (face.name) names.add(face.name);
      if (face.printed_name) names.add(face.printed_name);
    }
  }
  return [...names].map(normalizeSearch).join(" | ");
}

// ---------------------------------------------------------------- Printings

export const setCode = (card: Printing) => String(card.set || "").toUpperCase();
export const setName = (card: Printing) => card.set_name || card.setName || setCode(card) || "Édition inconnue";
export const isCustom = (card: Printing | null | undefined) => Boolean(card?.custom_asset || card?.lang === "custom" || card?.id?.startsWith("custom:"));
export const isFullArt = (card: Printing) => Boolean(card.full_art || card.fullArt);
export const isFoil = (card: Printing) => Boolean(card.foil || card.finishes?.some(finish => finish === "foil" || finish === "etched"));
export const manaCost = (entry: DeckEntry) => {
  const own = entry.selected?.mana_cost || entry.selected?.manaCost;
  if (own) return own;
  for (const card of entry.candidates || []) if (card.mana_cost || card.manaCost) return card.mana_cost || card.manaCost;
  return "";
};

/** « Innistrad #51 · FR », as the desktop tiles caption a printing. */
export function editionCaption(card: Printing | null | undefined): string {
  if (!card) return "Aucun visuel disponible";
  if (isCustom(card)) return "Visuel personnalisé";
  const number = card.collector_number ? ` #${card.collector_number}` : "";
  const language = card.lang ? ` · ${card.lang.toUpperCase()}` : "";
  return `${setName(card)}${number}${language}`;
}

export function sourceLabel(card: Printing): string {
  if (isCustom(card)) return "Personnalisé";
  return card.image_status === "gatherer" ? "Gatherer" : card.source || "Scryfall";
}

/** Extension of the deck filter: one per set and language, as on the desktop. */
export function extensionKey(card: Printing): string {
  const set = card.set || card.set_name || card.setName || "";
  return isCustom(card) || !set ? "" : `${set.toLocaleLowerCase("fr")}|${(card.lang || "").toLocaleLowerCase()}`;
}
/** « Innistrad (ISD) · FR », or « Innistrad · FR » when the provider gives no set code. */
export function extensionLabel(card: Printing): string {
  const code = setCode(card);
  const name = card.set_name || card.setName || code;
  return `${name}${code && code !== name ? ` (${code})` : ""} · ${(card.lang || "?").toUpperCase()}`;
}
export function extensionOptions(entries: DeckEntry[]): { key: string; label: string }[] {
  const options = new Map<string, string>();
  for (const entry of entries) for (const card of entry.candidates || []) {
    const key = extensionKey(card);
    if (key && !options.has(key)) options.set(key, extensionLabel(card));
  }
  return [...options].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

// ---------------------------------------------------------------- Edition filters

export type EditionFilters = { fullArt: boolean; foil: boolean; highDpi: boolean; fr: boolean; en: boolean };
export const DEFAULT_EDITION_FILTERS: EditionFilters = { fullArt: false, foil: false, highDpi: false, fr: true, en: true };

export function faceImages(images: CardImage[] | undefined, mode: FaceMode): CardImage[] {
  if (!images?.length) return [];
  const at = (face: number) => images.filter((image, position) => (image.face_index ?? position) === face);
  return mode === "face1" ? at(0) : mode === "face2" ? at(1) : [...at(0), ...at(1)];
}
/** Lowest DPI of the faces to print, or null when one is not measured or failed. */
export function printDpi(images: CardImage[] | undefined, mode: FaceMode = "both"): number | null {
  const faces = faceImages(images, mode);
  if (!faces.length || faces.some(face => !Number.isFinite(face.dpi) || face.dpi <= 0)) return null;
  return Math.min(...faces.map(face => face.dpi));
}

/**
 * Printings offered by the edition filters, in the deck's order.
 * Full art and foil combine like the desktop (either one); the DPI filter then hides the
 * printings measured under 200 DPI, keeps the unmeasured ones and is ignored if it hides all.
 * No language ticked offers every language. The extension applies when the card has it.
 */
export function offeredPrintings(entry: DeckEntry, filters: EditionFilters, extension: string, measured: Measurements): Printing[] {
  const languages = [filters.fr && "fr", filters.en && "en"].filter(Boolean) as string[];
  let list = (entry.candidates || []).filter(card => {
    const language = (card.lang || "").toLocaleLowerCase();
    if (languages.length && (language === "fr" || language === "en") && !languages.includes(language)) return false;
    if ((filters.fullArt || filters.foil) && !((filters.fullArt && isFullArt(card)) || (filters.foil && isFoil(card)))) return false;
    return true;
  });
  if (extension) {
    const inExtension = list.filter(card => extensionKey(card) === extension);
    if (inExtension.length) list = inExtension;
  }
  if (filters.highDpi) {
    const eligible = list.filter(card => {
      const dpi = printDpi(measured[card.id] || entry.images_by_printing?.[card.id]);
      return dpi === null || dpi >= LOW_DPI;
    });
    if (eligible.length) list = eligible;
  }
  return list;
}

/** Previous or next offered printing after the current one, without wrapping, or null at either end. */
export function neighbourPrinting(entry: DeckEntry, currentId: string | undefined, delta: -1 | 1, offered: Printing[]): Printing | null {
  const order = new Map((entry.candidates || []).map((card, position) => [card.id, position]));
  const current = currentId !== undefined ? order.get(currentId) ?? -1 : -1;
  if (delta < 0) {
    for (let i = offered.length - 1; i >= 0; i--) if ((order.get(offered[i].id) ?? -1) < current) return offered[i];
    return null;
  }
  return offered.find(card => (order.get(card.id) ?? -1) > current) || null;
}

// ---------------------------------------------------------------- Copies and quality

/** Two printable faces, from the measured originals or from the provider's face images. */
export const hasTwoImages = (card: Printing | null | undefined, images?: CardImage[]) =>
  (images?.length ?? 0) >= 2 || (card?.card_faces?.filter(face => face.image_uris).length ?? 0) >= 2;
/** Keep « face 1 » or « face 2 » only when the new printing has two faces. */
export const keepFaceMode = (card: Printing, mode: FaceMode, images?: CardImage[]): FaceMode =>
  mode !== "both" && hasTwoImages(card, images) ? mode : "both";

export function copyChoices(entry: DeckEntry): CopyChoice[] {
  if (entry.copy_selections?.length) return entry.copy_selections;
  if (!entry.selected || entry.quantity <= 0) return [];
  return Array.from({ length: entry.quantity }, () => ({ printing_id: entry.selected!.id, face_mode: "both" as FaceMode }));
}
export function imagesFor(entry: DeckEntry, printingId: string, measured?: Measurements): CardImage[] | undefined {
  return entry.images_by_printing?.[printingId] || (printingId === entry.selected?.id && entry.selected_images?.length ? entry.selected_images : undefined) || measured?.[printingId];
}
/** True when every copy prints the same edition and faces. */
export function uniformChoice(entry: DeckEntry): CopyChoice | null {
  const copies = copyChoices(entry);
  if (!copies.length) return null;
  return copies.every(copy => copy.printing_id === copies[0].printing_id && copy.face_mode === copies[0].face_mode) ? copies[0] : null;
}

export type Quality = { dpi: number | null; unavailable: boolean; low: boolean };
/** Same rule as the desktop capsule: the lowest DPI over every copy and face to print. */
export type PrintedFace = { copy: number; face: number; dpi: number | null; missing: boolean };

/** Use the physical face index even if a reverse arrived before the front. */
export function printedFaces(entry: DeckEntry): PrintedFace[] {
  return copyChoices(entry).flatMap((choice, copy) => {
    const images = imagesFor(entry, choice.printing_id) || [];
    const card = entry.selected?.id === choice.printing_id ? entry.selected :
      entry.candidates.find(p => p.id === choice.printing_id);
    const two = hasTwoImages(card, images) || images.some(image => image.face_index === 1);
    const indexes = choice.face_mode === "face2" ? [1] : choice.face_mode === "face1" || !two ? [0] : [0, 1];
    return indexes.map(face => {
      const match = faceImages(images, face === 0 ? "face1" : "face2");
      return {copy, face, dpi: printDpi(match), missing: match.length !== 1 || !match[0].asset_id};
    });
  });
}

export function printWarnings(entry: DeckEntry): PrintedFace[] {
  if (entry.quantity <= 0) return [];
  const faces = printedFaces(entry);
  if (!faces.length) return [{copy: 0, face: 0, dpi: null, missing: true}];
  return faces.filter(face => face.missing || face.dpi === null || face.dpi < LOW_DPI);
}

export function entryQuality(entry: DeckEntry): Quality {
  const faces = printedFaces(entry);
  if (!faces.length || faces.some(face => face.dpi === null || face.missing)) {
    return { dpi: null, unavailable: true, low: false };
  }
  const dpi = Math.min(...faces.map(face => face.dpi!));
  return { dpi, unavailable: false, low: dpi < LOW_DPI };
}
export const needsReview = (entry: DeckEntry) => {
  if (entry.quantity <= 0) return false;
  const quality = entryQuality(entry);
  return quality.unavailable || quality.low;
};

/** Best measured FR printing above ``minimum``, else EN once every FR printing is measured. */
export function recommendPrinting(entry: DeckEntry, minimum: number, measured: Measurements): { card: Printing; dpi: number } | null {
  const best: Record<string, { card: Printing; dpi: number }> = {};
  let frenchPending = false;
  for (const card of entry.candidates || []) {
    const language = card.lang || "";
    if (language !== "fr" && language !== "en") continue;
    const images = measured[card.id] || entry.images_by_printing?.[card.id];
    if (!images) { if (language === "fr") frenchPending = true; continue; }
    const dpi = printDpi(images);
    if (dpi !== null && dpi > minimum && (!best[language] || dpi > best[language].dpi)) best[language] = { card, dpi };
  }
  return best.fr || (frenchPending ? null : best.en || null);
}

/** Desktop summary line: missing printings, copies without and with tokens, distinct cards. */
export function deckSummary(entries: DeckEntry[]): string {
  const cards = entries.filter(entry => entry.quantity > 0 && entrySection(entry) !== "tokens");
  const copies = cards.reduce((sum, entry) => sum + entry.quantity, 0);
  const tokens = entries.filter(entry => entry.quantity > 0 && entrySection(entry) === "tokens").reduce((sum, entry) => sum + entry.quantity, 0);
  const missing = cards.filter(entry => !entry.selected).length;
  const distinct = new Set(cards.map(entry => normalizeSearch(entry.selected?.name || entry.name))).size;
  const plural = (count: number, one: string, many: string) => `${count.toLocaleString("fr-FR")} ${count === 1 ? one : many}`;
  return [
    missing ? plural(missing, "impression introuvable", "impressions introuvables") : "",
    `${plural(copies, "carte", "cartes")} hors tokens`,
    `${(copies + tokens).toLocaleString("fr-FR")} avec tokens`,
    plural(distinct, "carte différente", "cartes différentes"),
  ].filter(Boolean).join(" · ");
}

export const problemsFor = (problems: Problem[], entry: DeckEntry) => problems.filter(problem => problem.entry_name === entry.name);

export function scryfallSearchUrl(entry: DeckEntry): string {
  const name = entry.selected?.name || entry.name;
  return `https://scryfall.com/search?${new URLSearchParams({ q: `!"${name}"`, unique: "prints" })}`;
}
