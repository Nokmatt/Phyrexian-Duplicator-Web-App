import type { ArtEffects } from "./art-effects.ts";
import { hasLoyaltyCost } from "./card-text.ts";
import type { Layer } from "./layers.ts";
import { readCost } from "./mana.ts";
import type { PartStyles } from "./parts.ts";

/**
 * « longText » donne au texte la moitié de la carte, « shortText » la donne à l'image, « column » les
 * pose côte à côte.
 */
export const SCENE_LAYOUTS = [
  "framed",
  "longText",
  "shortText",
  "column",
  "token",
  "extendedArt",
  "fullArt",
  "battle",
] as const;

/** La rareté donne sa couleur au symbole d'extension. */
export const RARITIES = ["common", "uncommon", "rare", "mythic"] as const;
export type Rarity = (typeof RARITIES)[number];

/** Les dessins du cadre au fil des éditions, par l'année où chacun commence. */
export const ERAS = ["1993", "1997", "2003", "2015", "future"] as const;
export type Era = (typeof ERAS)[number];
/** Les deux premiers cadres : ni bandeau ni filet, des lettres claires gravées dans la matière. */
export const isOldEra = (era: Era): boolean => era === "1993" || era === "1997";

/** Ce qu'une carte double face montre près de son nom. Chaque recto est suivi de son verso. */
export const SIDE_MARKS = [
  "triangle",
  "back",
  "modalFront",
  "modalBack",
  "sun",
  "moon",
  "compass",
  "land",
  "spark",
  "flame",
  "fanClosed",
  "fanOpen",
] as const;
export type SideMark = (typeof SIDE_MARKS)[number];
/** Ces versos ont des bandeaux foncés, écrits en clair. */
const DARK_SIDES: ReadonlySet<SideMark | null> = new Set<SideMark>([
  "back",
  "modalBack",
  "moon",
  "fanOpen",
]);

/** Une carte dessinée par la personne, décrite sans aucun pixel : l'écran et le PDF la dessinent pareil. */
export type Scene = {
  version: 1;
  layout: (typeof SCENE_LAYOUTS)[number];
  /** Le dessin du cadre, et le code de l'édition choisie pour l'obtenir. */
  era: Era;
  set: string | null;
  /** « auto » suit le coût de mana. */
  color: "auto" | "custom" | SceneColor;
  /** La couleur choisie par la personne, pour « custom ». */
  tint: string;
  /** La seconde moitié du cadre, pour « custom ». Absente : une seule couleur. */
  secondTint: string | null;
  /** Une couronne au-dessus du nom. */
  hasCrown: boolean;
  /** Une grande illustration qui va jusqu'aux bords de la carte. */
  isBorderless: boolean;
  /** Un cadre sombre : bandeaux et textes foncés, écrits en clair. */
  isInverted: boolean;
  rarity: Rarity;
  name: string;
  /** Le vrai nom d'une carte qui en porte un autre, en petit sous le titre. Vide : un seul nom. */
  secondName: string;
  /** `null` : une carte à une seule face. */
  sideMark: SideMark | null;
  /** Ce que cette face rappelle de l'autre : « 4/4 », ou « Terrain {T} : Ajoutez {W}. » */
  otherFace: string;
  /** Une face sans coût dit ses couleurs par une pastille devant son type : « BR ». */
  colorDot: string;
  cost: string;
  typeText: string;
  rules: string;
  flavor: string;
  stats: string;
  artist: string;
  /** Opacité des fonds de texte, de 0 à 100. */
  veil: number;
  /** Agrandissement de l'illustration, puis sa position : 0 au centre, −1 et 1 aux bords. */
  art: { zoom: number; x: number; y: number; effects?: ArtEffects };
  /** Textes et images posés par la personne, du fond vers le dessus. */
  layers: Layer[];
  /** La pastille brillante du bas. `null` : selon la rareté. */
  hasStamp: boolean | null;
  /** Ce que la personne a changé sur chaque élément de la carte. */
  parts: PartStyles;
  /** L'ordre choisi entre les éléments et les calques, du fond vers le dessus. Vide : celui d'origine. */
  order: string[];
};

export const SCENE_COLORS = [
  "white",
  "blue",
  "black",
  "red",
  "green",
  "gold",
  "artifact",
  "land",
] as const;
export type SceneColor = (typeof SCENE_COLORS)[number];

export const EMPTY_SCENE: Scene = {
  version: 1,
  era: "2015",
  set: null,
  layout: "framed",
  color: "auto",
  tint: "#7a5ac8",
  secondTint: null,
  hasCrown: false,
  isBorderless: false,
  isInverted: false,
  rarity: "common",
  name: "",
  secondName: "",
  sideMark: null,
  otherFace: "",
  colorDot: "",
  cost: "",
  typeText: "",
  rules: "",
  flavor: "",
  stats: "",
  artist: "",
  veil: 85,
  art: { zoom: 1, x: 0, y: 0 },
  layers: [],
  hasStamp: null,
  parts: {},
  order: [],
};
export const MAX_ZOOM = 4;
/** À la main, on dépasse le curseur. */
export const ART_LIMITS = { zoom: [0.01, 100], place: [-50, 50] } as const;
/** Sous 1, l'illustration ne couvre plus sa fenêtre : un fond flou, tiré d'elle, remplit le reste. */
export const MIN_ZOOM = 0.3;
/** Longueurs admises, pour l'écran comme pour un fichier importé. */
export const SCENE_LIMITS = {
  name: 100,
  secondName: 100,
  otherFace: 60,
  colorDot: 5,
  cost: 60,
  typeText: 100,
  rules: 1500,
  flavor: 600,
  stats: 12,
  artist: 80,
} as const;

/** La présentation d'une autre carte sur celle-ci : les textes et l'illustration restent. */
export const withStyle = (
  scene: Scene,
  {
    layout,
    era,
    set,
    color,
    tint,
    secondTint,
    hasCrown,
    isBorderless,
    isInverted,
    hasStamp,
    veil,
    layers,
    parts,
    order,
  }: Scene,
  newId: () => string,
): Scene => {
  const ids = new Map(layers.map(({ id }) => [id, newId()]));
  return {
    ...scene,
    layout,
    era,
    set,
    color,
    tint,
    secondTint,
    hasCrown,
    isBorderless,
    isInverted,
    hasStamp,
    veil,
    parts,
    order: order.map((id) => ids.get(id) ?? id),
    layers: layers.map((layer) => ({ ...layer, id: ids.get(layer.id) ?? layer.id })),
  };
};

/** La carte entière, en pixels à 600 DPI. Tous les repères ci-dessous sont dans cette unité. */
export const SCENE_SIZE = { width: 1500, height: 2100 } as const;
export type Box = { x: number; y: number; width: number; height: number };
/** Les proportions de cartes imprimées, relevées à la règle. `frame` : la plaque de matière. */
export const SCENE_BOXES = {
  frame: { x: 60, y: 57, width: 1380, height: 1823 },
  name: { x: 90, y: 96, width: 1320, height: 120 },
  art: { x: 112, y: 228, width: 1276, height: 936 },
  type: { x: 90, y: 1179, width: 1320, height: 116 },
  text: { x: 112, y: 1309, width: 1276, height: 623 },
  stats: { x: 1174, y: 1862, width: 245, height: 123 },
  credits: { x: 100, y: 1956, width: 1300, height: 76 },
  /** « Carte personnelle » s'écrit à droite de cette boîte. */
  notice: { x: 820, y: 1956, width: 580, height: 76 },
} as const;
type Boxes = Record<keyof typeof SCENE_BOXES, Box>;
/** Les premiers cadres : la matière va jusqu'en bas, et le texte s'y creuse. */
const OLD_BOXES: Boxes = {
  frame: { x: 74, y: 82, width: 1352, height: 1932 },
  name: { x: 122, y: 84, width: 1290, height: 108 },
  art: { x: 164, y: 205, width: 1172, height: 936 },
  type: { x: 122, y: 1147, width: 1262, height: 108 },
  text: { x: 164, y: 1262, width: 1172, height: 595 },
  stats: { x: 1080, y: 1846, width: 290, height: 110 },
  credits: { x: 160, y: 1868, width: 1180, height: 66 },
  notice: { x: 760, y: 1932, width: 576, height: 66 },
};
const MIDDLE_BOXES: Boxes = {
  frame: { x: 74, y: 74, width: 1352, height: 1952 },
  name: { x: 110, y: 118, width: 1280, height: 107 },
  art: { x: 126, y: 243, width: 1248, height: 921 },
  type: { x: 110, y: 1184, width: 1280, height: 107 },
  text: { x: 126, y: 1312, width: 1248, height: 590 },
  stats: { x: 1150, y: 1846, width: 245, height: 120 },
  credits: { x: 122, y: 1905, width: 1000, height: 68 },
  notice: { x: 820, y: 1944, width: 556, height: 68 },
};
/** Relevés sur de vraies batailles couchées. Les mentions restent au bas de la carte tenue droite. */
const BATTLE_BOXES: Boxes = {
  ...SCENE_BOXES,
  name: { x: 234, y: 70, width: 1740, height: 120 },
  art: { x: 168, y: 58, width: 1872, height: 1378 },
  type: { x: 234, y: 873, width: 1740, height: 112 },
  text: { x: 252, y: 1000, width: 1704, height: 436 },
  stats: { x: 1888, y: 1302, width: 168, height: 168 },
};
/** Une grande illustration garde les repères récents, et descend jusqu'aux mentions. */
const FULL: Box = { ...SCENE_BOXES.frame, height: 1883 };
/** Sans bord : d'un côté à l'autre de la carte, jusqu'aux mentions. */
export const BORDERLESS: Box = { x: 0, y: 0, width: 1500, height: 1938 };
/** Sans aucun texte, le type descend en bas de la carte. */
const LOW_TYPE = 1724;
/** La hauteur que l'illustration cède au texte, ou qu'elle lui prend. */
const GIVEN = { longText: 400, shortText: -323 } as const;
type Placed = Pick<Scene, "layout"> &
  Partial<Pick<Scene, "era" | "stats" | "rules" | "flavor" | "isBorderless">>;
export const hasText = ({ rules = "", flavor = "" }: Partial<Pick<Scene, "rules" | "flavor">>) =>
  rules.trim() !== "" || flavor.trim() !== "";
/** Un planeswalker : ses coûts pendent à gauche du texte, et sa loyauté a son propre écusson. */
export const isWalker = ({ layout, stats = "", rules = "" }: Placed): boolean =>
  layout !== "column" && layout !== "battle" && !stats.includes("/") && hasLoyaltyCost(rules);
/** Une carte rebaptisée reste connue sous son vrai nom. */
export const cardName = ({ name, secondName }: Pick<Scene, "name" | "secondName">): string =>
  secondName.trim() || name.trim();

/** Une bataille se lit couchée : son haut est le côté gauche de la carte tenue droite. */
export const isSideways = ({ layout }: Pick<Scene, "layout">): boolean => layout === "battle";
/** La feuille où la carte se dessine : couchée pour une bataille. */
export const sheetSize = (scene: Pick<Scene, "layout">): { width: number; height: number } =>
  isSideways(scene) ? { width: SCENE_SIZE.height, height: SCENE_SIZE.width } : SCENE_SIZE;
/** Un point de la feuille, sur la carte tenue droite. */
export const uprightPoint = (
  scene: Pick<Scene, "layout">,
  { x, y }: { x: number; y: number },
): { x: number; y: number } => (isSideways(scene) ? { x: y, y: SCENE_SIZE.height - x } : { x, y });
/** La place d'une boîte de la feuille sur la carte tenue droite. */
export function uprightBox(scene: Pick<Scene, "layout">, { x, y, width, height }: Box): Box {
  if (!isSideways(scene)) return { x, y, width, height };
  return { ...uprightPoint(scene, { x: x + width, y }), width: height, height: width };
}

/** Le milieu de l'indicateur, au bout gauche du bandeau du nom. La flèche du verso est à droite. */
export function markSpot(scene: Placed & Pick<Scene, "sideMark">): { x: number; y: number } {
  const { name } = sceneBoxes(scene);
  const inset = name.height / 2 - 2;
  const x = scene.sideMark === "back" ? name.x + name.width - inset : name.x + inset;
  return { x, y: name.y + name.height / 2 };
}
/** Deux faces au choix : l'autre se rappelle dans une étiquette, en bas à gauche. */
export const isModalSide = (mark: SideMark | null | undefined): boolean =>
  mark === "modalFront" || mark === "modalBack";
/** L'étiquette de l'autre face, ou la place de sa force et de son endurance. */
export function otherFaceBox(scene: Placed & Pick<Scene, "sideMark">): Box {
  const { text } = sceneBoxes(scene);
  const bottom = text.y + text.height;
  if (isModalSide(scene.sideMark)) return { x: 55, y: bottom - 76, width: 650, height: 86 };
  const middle = bottom - (isSideways(scene) ? 190 : 126);
  return { x: text.x + text.width - 136, y: middle - 30, width: 124, height: 60 };
}

/** Le petit bandeau du second nom, pendu sous celui du nom. */
export function secondNameBox(scene: Placed): Box {
  const { name } = sceneBoxes(scene);
  return { x: name.x + 55, y: name.y + name.height, width: name.width - 110, height: 82 };
}

/** L'illustration touche les deux côtés de la carte ; le nom et le texte gardent leur cadre. */
export const isExtended = ({ layout }: Pick<Scene, "layout">): boolean => layout === "extendedArt";

/** L'illustration passe sous les bandeaux et les textes : ni plaque, ni filet autour d'elle. */
export const isOverArt = ({ layout }: Pick<Scene, "layout">): boolean =>
  layout === "fullArt" || layout === "token" || layout === "battle";

const CHAPTER = /^((?:I{1,3}|IV|VI{0,3})(?:, ?(?:I{1,3}|IV|VI{0,3}))*)\s+[—–-](?:\s+(.*))?$/;
/** Les paragraphes d'une saga, chacun avec les chapitres qui le déclenchent. Aucun chapitre : null. */
export function sagaChapters({
  layout,
  rules = "",
}: Placed): { numbers: string[]; text: string }[] | null {
  if (layout !== "column") return null;
  const rows = rules
    .split("\n")
    .filter((each) => each.trim() !== "")
    .map((each) => {
      const [, numbers, text = ""] = CHAPTER.exec(each.trim()) ?? [];
      return numbers ? { numbers: numbers.split(/, ?/), text } : { numbers: [], text: each };
    });
  return rows.some(({ numbers }) => numbers.length > 0) ? rows : null;
}
/** Une créature-saga : ses chapitres à gauche de l'illustration, le reste de son texte sous son type. */
export function sagaPanels(scene: Placed): {
  intro: string;
  rows: { numbers: string[]; text: string }[];
  rest: string;
  strip: Box;
  panel: Box;
} | null {
  const all = scene.stats?.includes("/") ? sagaChapters(scene) : null;
  if (!all) return null;
  const first = all.findIndex(({ numbers }) => numbers.length > 0);
  const last = all.findLastIndex(({ numbers }) => numbers.length > 0);
  const words = (rows: typeof all) => rows.map(({ text }) => text).join("\n");
  const intro = words(all.slice(0, first));
  const { x, y, width } = SCENE_BOXES.art;
  const top = intro ? y + 198 : y;
  return {
    intro,
    // Le titre d'un chapitre s'écrit en italique.
    rows: all
      .slice(first, last + 1)
      .map((row) => ({ ...row, text: row.text.replace(/^([^*.—]{2,40} —)(?= )/, "*$1*") })),
    rest: words(all.slice(last + 1)),
    strip: { x, y, width, height: top - y },
    panel: { x, y: top, width: 636, height: 1580 - top },
  };
}
const GAIN = /^((?:\{[^{}\s]{1,8}\})+)\s*:\s*((?:niveau|level)\s+\d+)$/i;
/** Une classe : chaque niveau, son prix et son texte. Le premier n'a pas de prix. Aucun niveau : null. */
export function classLevels({ layout, rules = "" }: Placed) {
  if (layout !== "column") return null;
  const levels = [{ cost: "", label: "", rows: [] as string[] }];
  for (const row of rules.split("\n").filter((each) => each.trim() !== "")) {
    const [, cost, label] = GAIN.exec(row.trim()) ?? [];
    if (cost && label) levels.push({ cost, label, rows: [] });
    else levels.at(-1)?.rows.push(row);
  }
  if (levels.length < 2) return null;
  return levels.map(({ cost, label, rows }) => ({ cost, label, text: rows.join("\n") }));
}
const LEVEL = /^(level|niveau)\s+(\d+(?:\s?[-–—]\s?\d+|\s?\+))(?:\s+([\d*+X-]+\/[\d*+X-]+))?$/i;
const POWER = /^[\d*+X-]+\/[\d*+X-]+$/i;
/** Une montée de niveau : trois bandes, chacune avec sa force et son endurance. Aucun niveau : null. */
export function levelBands(scene: Placed) {
  const { layout, rules = "", stats = "" } = scene;
  if (["column", "token", "battle"].includes(layout)) return null;
  const bands = [{ word: "", range: "", stats, rows: [] as string[] }];
  for (const row of rules.split("\n").map((each) => each.trim())) {
    const [, word, range, inlinePower] = LEVEL.exec(row) ?? [];
    const band = bands.at(-1);
    if (word && range) bands.push({ word, range, stats: inlinePower ?? "", rows: [] });
    else if (band?.range && !band.stats && band.rows.length === 0 && POWER.test(row))
      band.stats = row;
    else if (row) band?.rows.push(row);
  }
  if (bands.length < 2) return null;
  const { text } = placedBoxes(scene);
  const height = text.height / bands.length;
  return bands.map(({ rows, ...band }, index) => {
    const box = { ...text, y: text.y + index * height, height };
    const middle = box.y + height / 2;
    const tall = Math.max(12, Math.min(158, height - 24));
    return {
      ...band,
      text: rows.join("\n"),
      box,
      tag: { x: box.x + 5, y: middle - tall / 2, width: 228, height: tall },
      power: { x: box.x + box.width - 252, y: middle - 60, width: 274, height: 120 },
    };
  });
}
const SPELL = /^(.+?)\s+((?:\{[^{}\s]{1,8}\})+)\s+[—–-]\s+(.*\b(?:adventure|aventure)\b.*)$/i;
/** L'aventure d'une carte : la ligne « Nom {1}{R} — Éphémère : aventure », puis le texte de ce sort. */
export function adventureOf({ layout, rules = "" }: Placed) {
  if (["shortText", "column", "token", "battle"].includes(layout)) return null;
  const rows = rules.split("\n");
  const at = rows.findIndex((each) => SPELL.test(each.trim()));
  const [, name, cost, type] = SPELL.exec(rows[at]?.trim() ?? "") ?? [];
  if (!name || !cost || !type) return null;
  return {
    name,
    cost,
    type,
    text: rows.slice(at + 1).join("\n"),
    main: rows.slice(0, at).join("\n"),
  };
}
export function sceneBoxes(scene: Placed): Boxes {
  const boxes = placedBoxes(scene);
  const [base] = levelBands(scene) ?? [];
  if (base) return { ...boxes, stats: base.power };
  if (!isWalker(scene)) return boxes;
  const { text } = boxes;
  return {
    ...boxes,
    text: { ...text, x: text.x + 58, width: text.width - 58 },
    stats: { x: 1196, y: 1838, width: 236, height: 152 },
  };
}
function placedBoxes(scene: Placed): Boxes {
  const { layout, stats, era = "2015", isBorderless } = scene;
  if (layout === "fullArt" && !isBorderless && !hasText(scene))
    return { ...SCENE_BOXES, art: FULL, type: { ...SCENE_BOXES.type, y: LOW_TYPE } };
  if (layout === "fullArt") return { ...SCENE_BOXES, art: isBorderless ? BORDERLESS : FULL };
  if (layout === "battle") return BATTLE_BOXES;
  if (layout === "token") {
    const { frame: plate, type, text } = SCENE_BOXES;
    const { rules = "", flavor = "" } = scene;
    const rows = `${rules}\n${flavor}`.split("\n").filter((each) => each.trim() !== "");
    const count = rows.reduce((sum, each) => sum + Math.ceil(each.length / 48), 0);
    // Les vrais jetons ont trois hauteurs de texte : aucun, quelques lignes, ou l'ordinaire.
    const y = count === 0 ? LOW_TYPE : count < 4 ? 1413 : type.y;
    const top = y + type.height + 14;
    return {
      ...SCENE_BOXES,
      art: plate,
      type: { ...type, y },
      text: { ...text, y: top, height: text.y + text.height - top },
    };
  }
  const base = era === "2015" ? SCENE_BOXES : isOldEra(era) ? OLD_BOXES : MIDDLE_BOXES;
  const { art, type, text } = base;
  if (layout === "framed") return base;
  if (layout === "extendedArt") {
    // Elle commence sous le bandeau du nom et finit sous celui du type.
    const y = art.y - 38;
    const height = type.y + type.height - y;
    return { ...base, art: { x: 0, y, width: SCENE_SIZE.width, height } };
  }
  // Un type posé tout en bas laisse sa place à la force et à l'endurance.
  const bottom = text.y + text.height;
  const low = {
    ...type,
    y: bottom - type.height,
    width: stats ? base.stats.x - 24 - type.x : type.width,
  };
  const tall = low.y - 15 - art.y;
  const panels = sagaPanels(scene);
  if (panels) {
    const { strip, panel } = panels;
    const x = panel.x + panel.width + 2;
    return {
      ...SCENE_BOXES,
      art: { x, y: panel.y, width: strip.x + strip.width - x, height: panel.height },
      type: { ...SCENE_BOXES.type, y: 1595 },
      text: { ...SCENE_BOXES.text, y: 1725, height: 207 },
    };
  }
  if (sagaChapters(scene)) {
    const width = 630;
    const y = era === "2015" ? 1774 : low.y;
    const right = art.x + art.width;
    const x = text.x + width + 2;
    const height = y - 15 - art.y;
    return {
      ...base,
      art: { x, y: art.y, width: right - x, height },
      text: { x: text.x, y: art.y, width, height },
      type: { ...type, y },
    };
  }
  if (layout === "column") {
    const width = Math.round(art.width * 0.498);
    const x = art.x + width + 4;
    return {
      ...base,
      art: { ...art, width, height: tall },
      text: { x, y: art.y, width: text.x + text.width - x, height: tall },
      type: low,
    };
  }
  // Sans aucun texte, l'image descend jusqu'au type.
  if (layout === "shortText" && !hasText(scene))
    return {
      ...base,
      art: { ...art, height: tall },
      type: low,
      text: { ...text, y: low.y - 15, height: 0 },
    };
  const given = GIVEN[layout];
  return {
    ...base,
    art: { ...art, height: art.height - given },
    type: { ...type, y: type.y - given },
    text: { ...text, y: text.y - given, height: text.height + given },
  };
}
export const artBox = (scene: Placed): Box => sceneBoxes(scene).art;

/** Deux ou trois lignes, comme sur la plupart des jetons. */
export const isShortText = ({ rules, flavor }: Pick<Scene, "rules" | "flavor">): boolean =>
  `${rules}\n${flavor}`.trim().split("\n").length < 3 && rules.length + flavor.length < 120;

/** Une estimation, avant tout dessin : au-delà, le texte d'un cadre ordinaire serait minuscule. */
export function isLongText({ rules, flavor }: Pick<Scene, "rules" | "flavor">): boolean {
  const paragraphs = `${rules}\n${flavor}`.split("\n").filter(Boolean);
  const lines = paragraphs.reduce((sum, each) => sum + Math.ceil(each.length / 58) + 0.4, 0);
  return lines > 9;
}

const COLOR_OF: Record<string, SceneColor> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
};

/** Une créature, avec « 3/3 », n'a jamais de capacité de loyauté. */
export const hasLoyalty = ({ stats }: Pick<Scene, "stats">) => !stats.includes("/");

const costColors = (cost: string) => [...new Set((readCost(cost) ?? "").match(/[WUBRG]/g) ?? [])];

/** Un coût de deux couleurs partage le cadre entre elles, dans l'ordre du coût. */
export function splitColors({
  color,
  cost,
}: Pick<Scene, "color" | "cost">): [SceneColor, SceneColor] | null {
  if (color !== "auto") return null;
  const colors = costColors(cost);
  const [left, right] = colors.map((letter) => COLOR_OF[letter]);
  return colors.length === 2 && left && right ? [left, right] : null;
}

const BASIC_TYPES: Record<string, RegExp> = {
  W: /\b(?:plains|plaine)\b/i,
  U: /(?<!\p{L})(?:island|île)(?!\p{L})/iu,
  B: /\b(?:swamp|marais)\b/i,
  R: /\b(?:mountain|montagne)\b/i,
  G: /(?<!\p{L})(?:forest|forêt)(?!\p{L})/iu,
};
const ANY_COLOR = /\bany (?:one )?colou?r\b|n['’]importe quelle couleur|couleur de votre choix/i;

/** Un terrain porte les couleurs qu'il produit : deux au plus, sinon le doré. Aucune : il reste neutre. */
export function landColors({
  color,
  rules,
  typeText,
}: Pick<Scene, "color" | "rules" | "typeText">): [SceneColor, SceneColor] | null {
  if (color !== "land") return null;
  const written = (rules.toUpperCase().match(/\{[^{}\s]{1,8}\}/g) ?? []).join("");
  // Dans l'ordre du texte : « {G} ou {U} » met le vert à gauche, comme sur la carte.
  const colors = Object.entries(BASIC_TYPES)
    .map(([letter, name]) => {
      const inRules = written.indexOf(letter);
      const inType = typeText.search(name);
      return { letter, at: inRules >= 0 ? inRules : inType >= 0 ? 1000 + inType : -1 };
    })
    .filter(({ at }) => at >= 0)
    .toSorted((one, other) => one.at - other.at)
    .map(({ letter }) => COLOR_OF[letter] as SceneColor);
  if (colors.length > 2 || ANY_COLOR.test(rules)) return ["gold", "gold"];
  const [left, right = left] = colors;
  return left && right ? [left, right] : null;
}

/** Un terrain de base sans texte montre son symbole de mana en grand : « {W} », ou null. */
export function basicSymbol(scene: Pick<Scene, "typeText" | "rules" | "flavor">): string | null {
  if (hasText(scene) || !/\bbasic\b|\bde base\b/i.test(scene.typeText)) return null;
  const found = Object.entries(BASIC_TYPES).filter(([, name]) => name.test(scene.typeText));
  const [letter] = found[0] ?? [];
  return letter && found.length === 1 ? `{${letter}}` : null;
}

/** Le cadre sombre n'existe qu'au dessin récent, et pas sous une grande illustration. */
export const hasDarkFrame = ({
  layout,
  isInverted = false,
  era = "2015",
}: Pick<Scene, "layout"> & Partial<Pick<Scene, "isInverted" | "era">>): boolean =>
  isInverted && era === "2015" && !isOverArt({ layout });

const DARK_PARTS = new Set(["name", "nameBar", "type", "typeBar", "symbol", "stats", "statsBox"]);
/** Le verso d'une carte double face, aux bandeaux foncés. */
export const isDarkSide = ({ sideMark = null }: Partial<Pick<Scene, "sideMark">>): boolean =>
  DARK_SIDES.has(sideMark);
/** Les couleurs de la pastille, sans doublon ni lettre inconnue. */
export const dotColors = ({ colorDot }: Pick<Scene, "colorDot">): SceneColor[] =>
  [...new Set(colorDot.toUpperCase())].flatMap((letter) => COLOR_OF[letter] ?? []);
/** Ce bandeau ou ce texte est-il sombre, et donc écrit en clair ? */
export const isDarkPart = (
  scene: Pick<Scene, "layout" | "color" | "cost"> &
    Partial<Pick<Scene, "isInverted" | "era" | "sideMark">>,
  part: string,
): boolean =>
  scene.layout === "fullArt" ||
  hasDarkFrame(scene) ||
  (isDarkSide(scene) && DARK_PARTS.has(part)) ||
  (isExtended(scene) && (part === "type" || part === "typeBar" || part === "symbol")) ||
  (scene.layout === "token" &&
    (part === "name" || part === "nameBar") &&
    sceneColor(scene) !== "white");

/** Une seule couleur dans le coût donne son cadre, plusieurs le doré, aucune l'artefact. */
export function sceneColor({ color, cost }: Pick<Scene, "color" | "cost">): SceneColor | "custom" {
  if (color !== "auto") return color;
  return frameColor(costColors(cost));
}

/** Le cadre de ces couleurs, écrites W, U, B, R ou G. */
export function frameColor(letters: readonly string[]): SceneColor {
  const colors = [...new Set(letters)];
  if (colors.length > 1) return "gold";
  return COLOR_OF[colors[0] ?? ""] ?? "artifact";
}

/** La partie de l'illustration que montre sa fenêtre. Dézoomée, elle déborde de l'image. */
export function artCrop(
  image: { width: number; height: number },
  box: Pick<Box, "width" | "height">,
  { zoom, x, y }: Scene["art"],
): Box {
  const scale = Math.max(box.width / image.width, box.height / image.height) * zoom;
  const width = box.width / scale;
  const height = box.height / scale;
  return {
    x: ((image.width - width) * (1 + x)) / 2,
    y: ((image.height - height) * (1 + y)) / 2,
    width,
    height,
  };
}

/** La taille qu'aurait la carte entière si tout avait la finesse de l'illustration : elle donne ses DPI. */
export function artResolution(
  image: { width: number; height: number },
  scene: Pick<Scene, "layout" | "art"> & Partial<Pick<Scene, "parts">>,
): { width: number; height: number } {
  const ratio = artFineness(image, scene);
  return {
    width: Math.round(SCENE_SIZE.width * ratio),
    height: Math.round(SCENE_SIZE.height * ratio),
  };
}
/** Les pixels du fichier pour un pixel de la carte à 600 DPI : le zoom et la taille du calque comptent. */
function artFineness(
  image: { width: number; height: number },
  scene: Pick<Scene, "layout" | "art"> & Partial<Pick<Scene, "parts">>,
): number {
  const box = artBox(scene);
  const { width } = artCrop(image, box, scene.art);
  return width / box.width / ((scene.parts?.art?.scale ?? 100) / 100);
}
/** La taille de l'image entière sur la carte à 600 DPI, ce qui dépasse de sa fenêtre compris. */
export function artOnCard(
  image: { width: number; height: number },
  scene: Pick<Scene, "layout" | "art"> & Partial<Pick<Scene, "parts">>,
): { width: number; height: number } {
  const ratio = artFineness(image, scene);
  return { width: Math.round(image.width / ratio), height: Math.round(image.height / ratio) };
}

/** Déplace l'illustration avec le doigt ou la souris. `dx` et `dy` sont en unités de la scène. */
export function moveArt(
  image: { width: number; height: number },
  scene: Pick<Scene, "layout" | "art">,
  dx: number,
  dy: number,
): Scene["art"] {
  // Sur une bataille, le doigt qui descend va vers la gauche de l'illustration.
  const [across, down] = isSideways(scene) ? [-dy, dx] : [dx, dy];
  const box = artBox(scene);
  const crop = artCrop(image, box, scene.art);
  const step = (delta: number, whole: number, part: number, size: number) => {
    const room = whole - part;
    return Math.abs(room) < 1 ? 0 : (-2 * delta * (part / size)) / room;
  };
  // Une place écrite à la main peut dépasser le bord : le doigt repart d'elle.
  const clamp = (value: number, from: number) => {
    const edge = Math.max(1, Math.abs(from));
    return Math.min(edge, Math.max(-edge, value));
  };
  return {
    ...scene.art,
    x: clamp(scene.art.x + step(across, image.width, crop.width, box.width), scene.art.x),
    y: clamp(scene.art.y + step(down, image.height, crop.height, box.height), scene.art.y),
  };
}
