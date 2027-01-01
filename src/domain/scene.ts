import { hasLoyaltyCost } from "./card-text.ts";
import type { Layer } from "./layers.ts";
import { readCost } from "./mana.ts";
import type { PartStyles } from "./parts.ts";

/**
 * « longText » donne au texte la moitié de la carte, « shortText » la donne à l'image, « column » les
 * pose côte à côte.
 */
export const SCENE_LAYOUTS = ["framed", "longText", "shortText", "column", "fullArt"] as const;

/** La rareté donne sa couleur au symbole d'extension. */
export const RARITIES = ["common", "uncommon", "rare", "mythic"] as const;
export type Rarity = (typeof RARITIES)[number];

/** Une carte dessinée par la personne, décrite sans aucun pixel : l'écran et le PDF la dessinent pareil. */
export type Scene = {
  version: 1;
  layout: (typeof SCENE_LAYOUTS)[number];
  /** « auto » suit le coût de mana. */
  color: "auto" | "custom" | SceneColor;
  /** La couleur choisie par la personne, pour « custom ». */
  tint: string;
  /** La seconde moitié du cadre, pour « custom ». Absente : une seule couleur. */
  secondTint: string | null;
  /** Une couronne au-dessus du nom. */
  hasCrown: boolean;
  rarity: Rarity;
  name: string;
  cost: string;
  typeText: string;
  rules: string;
  flavor: string;
  stats: string;
  artist: string;
  /** Opacité des fonds de texte, de 0 à 100. */
  veil: number;
  /** Agrandissement de l'illustration, puis sa position : 0 au centre, −1 et 1 aux bords. */
  art: { zoom: number; x: number; y: number };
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
  layout: "framed",
  color: "auto",
  tint: "#7a5ac8",
  secondTint: null,
  hasCrown: false,
  rarity: "common",
  name: "",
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
  { layout, color, tint, secondTint, hasCrown, hasStamp, veil, layers, parts, order }: Scene,
  newId: () => string,
): Scene => {
  const ids = new Map(layers.map(({ id }) => [id, newId()]));
  return {
    ...scene,
    layout,
    color,
    tint,
    secondTint,
    hasCrown,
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
/** Les proportions d'une carte imprimée récente, relevées à la règle. */
const FRAME: Box = { x: 60, y: 57, width: 1380, height: 1823 };
export const SCENE_BOXES = {
  frame: FRAME,
  name: { x: 90, y: 96, width: 1320, height: 120 },
  art: { x: 112, y: 228, width: 1276, height: 936 },
  type: { x: 90, y: 1179, width: 1320, height: 116 },
  text: { x: 112, y: 1309, width: 1276, height: 623 },
  stats: { x: 1174, y: 1862, width: 245, height: 123 },
  credits: { x: 100, y: 1956, width: 1300, height: 76 },
} as const;
const NO_TEXT: Box = { x: 112, y: 1801, width: 1276, height: 0 };
/** Une grande illustration descend jusqu'aux mentions. */
const FULL: Box = { ...FRAME, height: 1883 };
/** La hauteur que l'illustration cède au texte, ou qu'elle lui prend. */
const GIVEN = { longText: 400, shortText: -323 } as const;
type Placed = Pick<Scene, "layout"> & Partial<Pick<Scene, "stats" | "rules" | "flavor">>;
export const hasText = ({ rules = "", flavor = "" }: Partial<Pick<Scene, "rules" | "flavor">>) =>
  rules.trim() !== "" || flavor.trim() !== "";
/** Un planeswalker : ses coûts pendent à gauche du texte, et sa loyauté a son propre écusson. */
export const isWalker = ({ layout, stats = "", rules = "" }: Placed): boolean =>
  layout !== "column" && !stats.includes("/") && hasLoyaltyCost(rules);
export function sceneBoxes(scene: Placed): Record<keyof typeof SCENE_BOXES, Box> {
  const boxes = placedBoxes(scene);
  if (!isWalker(scene)) return boxes;
  const { text } = boxes;
  return {
    ...boxes,
    text: { ...text, x: text.x + 58, width: text.width - 58 },
    stats: { x: 1196, y: 1838, width: 236, height: 152 },
  };
}
function placedBoxes(scene: Placed): Record<keyof typeof SCENE_BOXES, Box> {
  const { layout, stats } = scene;
  const { art, type, text } = SCENE_BOXES;
  // Un type posé tout en bas laisse sa place à la force et à l'endurance.
  const low = { ...type, y: 1816, width: stats ? 1060 : type.width };
  if (layout === "fullArt") return { ...SCENE_BOXES, art: FULL };
  if (layout === "framed") return SCENE_BOXES;
  if (layout === "column")
    return {
      ...SCENE_BOXES,
      art: { ...art, width: 612, height: 1573 },
      text: { ...text, x: 736, y: art.y, width: 652, height: 1573 },
      type: low,
    };
  // Sans aucun texte, l'image descend jusqu'au type.
  if (layout === "shortText" && !hasText(scene))
    return { ...SCENE_BOXES, art: { ...art, height: 1573 }, type: low, text: NO_TEXT };
  const given = GIVEN[layout];
  return {
    ...SCENE_BOXES,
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
  scene: Pick<Scene, "layout" | "art">,
): { width: number; height: number } {
  const box = artBox(scene);
  const ratio = artCrop(image, box, scene.art).width / box.width;
  return {
    width: Math.round(SCENE_SIZE.width * ratio),
    height: Math.round(SCENE_SIZE.height * ratio),
  };
}

/** Déplace l'illustration avec le doigt ou la souris. `dx` et `dy` sont en unités de la scène. */
export function moveArt(
  image: { width: number; height: number },
  scene: Pick<Scene, "layout" | "art">,
  dx: number,
  dy: number,
): Scene["art"] {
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
    zoom: scene.art.zoom,
    x: clamp(scene.art.x + step(dx, image.width, crop.width, box.width), scene.art.x),
    y: clamp(scene.art.y + step(dy, image.height, crop.height, box.height), scene.art.y),
  };
}
