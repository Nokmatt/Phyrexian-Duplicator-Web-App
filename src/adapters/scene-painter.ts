import {
  type ArtEffects,
  applyEffects,
  enlarged,
  hasEffects,
  sharpen,
} from "../domain/art-effects.ts";
import {
  fitText,
  layoutText,
  type Measure,
  printedText,
  readCardText,
  type TextLine,
  type TextWord,
} from "../domain/card-text.ts";
import { CARD_FONTS, type CardFont, isCardFont } from "../domain/fonts.ts";
import { hexToRgb, type Layer } from "../domain/layers.ts";
import { parseManaCost, readCost } from "../domain/mana.ts";
import {
  asOriginal,
  BADGES,
  baseOf,
  isCopy,
  isPart,
  isPresent,
  type Part,
  type PartStyle,
  PLAIN_PART,
  type Placed,
  partEra,
  partStyle,
  STAMP_BOX,
  stackOf,
  WHOLE,
} from "../domain/parts.ts";
import {
  adventureOf,
  artCrop,
  type Box,
  basicSymbol,
  classLevels,
  dotColors,
  type Era,
  hasLoyalty,
  isDarkPart,
  isExtended,
  isModalSide,
  isOldEra,
  isOverArt,
  isSideways,
  isWalker,
  levelBands,
  markSpot,
  otherFaceBox,
  type Rarity,
  SCENE_SIZE,
  type Scene,
  sagaChapters,
  sagaPanels,
  sceneBoxes,
  sceneColor,
  secondNameBox,
  sheetSize,
  uprightBox,
  uprightPoint,
} from "../domain/scene.ts";
import { markOf, markRarity } from "../domain/set-mark.ts";
import {
  bar,
  costShield,
  type FramePart,
  frameMaterial,
  framePart,
  metal,
  rightSide,
  tagColor,
  WELL,
} from "./card-frame.ts";
import { mixed } from "./card-material.ts";
import { readSetSymbol } from "./set-symbol.ts";
import { drawDot, drawMark, MARK_RADIUS } from "./side-mark.ts";
import { sitePath } from "./site-path.ts";
import {
  bareSymbol,
  chapterHeight,
  chapterMark,
  groove,
  levelBar,
  openBook,
  ribbon,
} from "./special-text.ts";

/** Newsreader pour les règles, Philosopher pour les titres : libres (OFL), chargées avec l'éditeur. */
const FONT = "Foundry Card";
const TITLE = "Foundry Title";
/** La force, l'endurance et la loyauté : des chiffres gras, comme sur les vraies cartes. */
const NUMBERS = "Foundry Numbers";
/** Les titres des premiers cadres : une plume du Moyen Âge. */
const OLD_TITLE = "Foundry Old Title";
const FACES = [
  [FONT, "fonts/newsreader.woff2", "normal"],
  [FONT, "fonts/newsreader-italic.woff2", "italic"],
  [TITLE, "fonts/philosopher.woff2", "normal"],
  [NUMBERS, "fonts/philosopher-numbers.woff2", "normal"],
] as const;
/** Les titres d'une carte sont un peu plus étroits que la police. */
const NARROW = 0.93;
/** Les lettres des règles sont un peu plus larges sur les vraies cartes que dans notre police. */
const WIDE = 1.06;
/** Du bord du fond de texte à la première lettre. */
const MARGIN = 20;
async function loadFace(family: string, file: string, style: string) {
  const face = new FontFace(family, `url("${sitePath(file)}")`, { style });
  document.fonts.add(await face.load());
}
/** Charge une fois. Une police manquante changerait la carte en silence : l'échec remonte, et se retente. */
function once(load: () => Promise<unknown>): () => Promise<unknown> {
  let loading: Promise<unknown> | null = null;
  return () => {
    if (loading) return loading;
    const started = load();
    loading = started;
    started.catch(() => {
      loading = null;
    });
    return started;
  };
}
const loadFonts = once(() =>
  Promise.all(FACES.map(([family, file, style]) => loadFace(family, file, style))),
);
const loading = new Map<string, () => Promise<unknown>>();
export const loadCardFont = (name: CardFont): Promise<unknown> => {
  const load =
    loading.get(name) ?? once(() => loadFace(name, `fonts/${CARD_FONTS[name]}.woff2`, "normal"));
  loading.set(name, load);
  return load();
};
/** Les polices choisies à la main. Un nom inconnu est celui d'une police de l'ordinateur. */
const loadChosenFonts = ({ parts, layers }: Scene) => {
  const names = [
    ...Object.values(parts).map((style) => style?.font),
    ...layers.map((layer) => (layer.kind === "text" ? layer.font : null)),
  ];
  return Promise.all(
    [...new Set(names)].map((name) => (name && isCardFont(name) ? loadCardFont(name) : null)),
  );
};
const loadOldTitle = once(() => loadFace(OLD_TITLE, "fonts/almendra.woff2", "normal"));

/** Notre dessin de « engager » : une flèche qui tourne dans un rond. */
const TAP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#cac5c0"/><path d="M43 82C16 52 32 24 66 46" fill="none" stroke="#16120f" stroke-width="14"/><path d="M78 28 83 62 50 62z" fill="#16120f"/></svg>`;

const symbols = new Map<string, Promise<HTMLImageElement | null>>();

async function readSymbol(code: string): Promise<HTMLImageElement | null> {
  const file = parseManaCost(code)?.[0]?.file;
  if (!file && code !== "{T}") return null;
  const source = file ? await (await fetch(sitePath(`mana/${file}`))).text() : TAP;
  const image = new Image();
  // Sans taille écrite, certains navigateurs refusent de dessiner un SVG.
  image.src = URL.createObjectURL(
    new Blob([source.replace("<svg ", '<svg width="200" height="200" ')], {
      type: "image/svg+xml",
    }),
  );
  await image.decode();
  return image;
}

export type SceneAssets = ReadonlyMap<string, HTMLImageElement | HTMLCanvasElement | null>;

const pictures = new Map<string, Promise<HTMLImageElement>>();
async function readPicture(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
}

/** Le symbole de l'extension, parmi les images de la scène. */
const SET_MARK = "set";
/** Notre logo, gravé dans la pastille. */
const LOGO = "logos/foundry.webp";
let logo: Promise<HTMLImageElement> | null = null;
function loadLogo(): Promise<HTMLImageElement> {
  logo ??= readPicture(sitePath(LOGO));
  logo.catch(() => {
    logo = null;
  });
  return logo;
}

/** Tout ce qu'il faut pour dessiner cette scène : polices, symboles et images posées. */
export async function loadSceneAssets(scene: Scene): Promise<SceneAssets> {
  await Promise.all([loadFonts(), loadChosenFonts(scene)]);
  if (isOldEra(partEra(scene, "name"))) await loadOldTitle();
  const setCode = markOf(scene);
  const text = `${readCost(scene.cost) ?? ""}${Object.values(scene.parts)
    .map((style) => style?.text ?? "")
    .join(
      "",
    )}${scene.otherFace}${scene.rules}${scene.flavor}${basicSymbol(scene) ?? ""}`.toUpperCase();
  const codes = [...new Set(text.match(/\{[^{}\s]{1,8}\}/g) ?? [])];
  const placed = scene.layers.flatMap((layer) => (layer.kind === "image" ? [layer.image] : []));
  // Une image retirée de la carte ne reste pas en mémoire.
  for (const source of pictures.keys()) if (!placed.includes(source)) pictures.delete(source);
  return new Map<string, HTMLImageElement | HTMLCanvasElement | null>(
    await Promise.all([
      ...(setCode && isPresent(scene, "symbol")
        ? [readSetSymbol(setCode).then((image) => [SET_MARK, image] as const)]
        : []),
      ...(isPresent(scene, "stamp") ? [loadLogo().then((image) => [LOGO, image] as const)] : []),
      ...placed.map(async (source) => {
        const loading = pictures.get(source) ?? readPicture(source);
        pictures.set(source, loading);
        return [source, await loading] as const;
      }),
      ...codes.map(async (code) => {
        const loading = symbols.get(code) ?? readSymbol(code);
        symbols.set(code, loading);
        loading.catch(() => symbols.delete(code));
        return [code, await loading] as const;
      }),
    ]),
  );
}

const INK = "#16110f";
/** Les symboles des terrains de base. */
const BASIC_INKS: Record<string, string> = {
  "{W}": "#fffefb",
  "{U}": "#2448a6",
  "{B}": "#14110f",
  "{R}": "#cf1a20",
  "{G}": "#067238",
};
const linear = (value: number) => ((value / 255 + 0.055) / 1.055) ** 2.4;
const luminance = (red: number, green: number, blue: number) =>
  0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);

type Pen = {
  face: string;
  isOld: boolean;
  narrow: number;
  caps: CanvasFontVariantCaps;
  italic: boolean;
};
type Adventure = NonNullable<ReturnType<typeof adventureOf>>;

export type PaintReport = {
  /** Faux : ce texte ne tient pas, même au plus petit corps lisible. */
  fits: { name: boolean; type: boolean; text: boolean; stats: boolean };
  /** Faux : le texte se confond avec ce qu'il y a derrière. */
  isReadable: boolean;
  /** Ce qui se voit, du fond vers le dessus : l'écran y retrouve ce que le doigt touche. */
  placed: Placed[];
  /** Symboles écrits entre accolades mais sans dessin. */
  unknown: string[];
};

/**
 * Une illustration dézoomée ne remplit plus sa fenêtre : elle s'y prolonge en miroir, très floue,
 * et ses bords se fondent dans ce prolongement au lieu de s'arrêter net.
 */
function paintSmallArt(
  ctx: CanvasRenderingContext2D,
  art: ImageBitmap,
  window: Box,
  crop: { x: number; y: number; width: number; height: number },
) {
  const scale = window.width / crop.width;
  const placed = {
    x: -crop.x * scale,
    y: -crop.y * scale,
    width: art.width * scale,
    height: art.height * scale,
  };
  const sheet = (width: number, height: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Dessin impossible");
    context.imageSmoothingQuality = "high";
    return context;
  };
  const tiny = 24 / window.width;
  const small = sheet(placed.width * tiny, placed.height * tiny);
  small.drawImage(art, 0, 0, small.canvas.width, small.canvas.height);
  const around = sheet(24, window.height * tiny);
  for (let row = -4; row <= 4; row += 1)
    for (let column = -4; column <= 4; column += 1) {
      around.save();
      around.translate(
        (placed.x + (column + 0.5) * placed.width) * tiny,
        (placed.y + (row + 0.5) * placed.height) * tiny,
      );
      around.scale(column % 2 ? -1 : 1, row % 2 ? -1 : 1);
      const [width, height] = [placed.width * tiny, placed.height * tiny];
      around.drawImage(small.canvas, -width / 2, -height / 2, width, height);
      around.restore();
    }
  ctx.drawImage(around.canvas, window.x, window.y, window.width, window.height);

  const front = sheet(placed.width, placed.height);
  front.drawImage(art, 0, 0, placed.width, placed.height);
  front.globalCompositeOperation = "destination-out";
  const soft = Math.min(90, placed.width / 4, placed.height / 4);
  const fade = (x: number, y: number, toX: number, toY: number) => {
    const fill = front.createLinearGradient(x, y, toX, toY);
    fill.addColorStop(0, "#000000");
    fill.addColorStop(1, "transparent");
    front.fillStyle = fill;
    front.fillRect(0, 0, placed.width, placed.height);
  };
  // Un bord hors de la fenêtre n'a rien à fondre.
  if (placed.x > 1) fade(0, 0, soft, 0);
  if (placed.y > 1) fade(0, 0, 0, soft);
  if (placed.x + placed.width < window.width - 1) fade(placed.width, 0, placed.width - soft, 0);
  if (placed.y + placed.height < window.height - 1) fade(0, placed.height, 0, placed.height - soft);
  ctx.drawImage(front.canvas, window.x + placed.x, window.y + placed.y);
}

/** L'argent, l'or et l'orangé des raretés. Une commune reste noire. */
const METALS: Partial<Record<Rarity, [string, string, string]>> = {
  uncommon: ["#4b6878", "#cfe3ee", "#56717f"],
  rare: ["#82622c", "#ecca80", "#82622c"],
  mythic: ["#b23a17", "#f7a03c", "#b23a17"],
};

/** Sur les vraies cartes, seul un symbole noir a un bord blanc. Un métal n'a que du noir autour. */
const markEdge = (rarity: Rarity, color: string | null): string =>
  (color ? luminance(...hexToRgb(color)) < 0.05 : !METALS[rarity]) ? "#ffffff" : INK;

/** Notre symbole d'extension : une enclume, et non celui d'une édition qui existe. */
function mark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rarity: Rarity,
  color: string | null,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-44, -25);
  ctx.lineTo(40, -25);
  ctx.quadraticCurveTo(36, -3, 12, 1);
  ctx.quadraticCurveTo(10, 14, 26, 18);
  ctx.lineTo(26, 29);
  ctx.lineTo(-26, 29);
  ctx.lineTo(-26, 18);
  ctx.quadraticCurveTo(-10, 14, -12, 1);
  ctx.quadraticCurveTo(-34, -2, -44, -25);
  ctx.closePath();
  ctx.lineJoin = "round";
  const metal = METALS[rarity];
  ctx.lineWidth = 9;
  ctx.strokeStyle = markEdge(rarity, color);
  ctx.stroke();
  ctx.fillStyle = color ?? INK;
  if (metal && !color) {
    // Un métal qui brille en son milieu.
    const shine = ctx.createLinearGradient(-44, -25, 44, 29);
    for (const [index, color] of metal.entries()) shine.addColorStop(index / 2, color);
    ctx.fillStyle = shine;
  }
  ctx.fill();
  ctx.restore();
}

/** Le symbole d'une vraie extension : un liseré, et l'encre ou le métal de sa rareté. */
function setMark(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  { x, y, width, height }: Box,
  rarity: Rarity,
  color: string | null,
) {
  const scale = ctx.canvas.width / SCENE_SIZE.width;
  const inked = (fill: string | readonly string[]) => {
    const sheet = document.createElement("canvas");
    sheet.width = Math.max(1, Math.ceil(width * scale));
    sheet.height = Math.max(1, Math.ceil(height * scale));
    const pen = sheet.getContext("2d");
    if (!pen) return sheet;
    pen.drawImage(image, 0, 0, sheet.width, sheet.height);
    pen.globalCompositeOperation = "source-in";
    if (typeof fill === "string") pen.fillStyle = fill;
    else {
      const shine = pen.createLinearGradient(0, 0, sheet.width, sheet.height);
      for (const [index, stop] of fill.entries()) shine.addColorStop(index / 2, stop);
      pen.fillStyle = shine;
    }
    pen.fillRect(0, 0, sheet.width, sheet.height);
    return sheet;
  };
  /** La silhouette, décalée tout autour : un contour régulier, même dans les creux. */
  const around = (fill: string, size: number) => {
    const sheet = inked(fill);
    for (let step = 0; step < 24; step += 1) {
      const angle = (step / 24) * 2 * Math.PI;
      const [dx, dy] = [Math.cos(angle) * size, Math.sin(angle) * size];
      ctx.drawImage(sheet, x + dx, y + dy, width, height);
    }
  };
  const metal = color ? undefined : METALS[rarity];
  around(markEdge(rarity, color), 4);
  ctx.drawImage(inked(metal ?? color ?? INK), x, y, width, height);
}

/** Une image posée, d'une seule teinte. Ce qui est transparent le reste. */
function recolored(image: HTMLImageElement | HTMLCanvasElement, color: string): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = image.width;
  sheet.height = image.height;
  const pen = sheet.getContext("2d");
  if (!pen) return sheet;
  pen.drawImage(image, 0, 0);
  pen.globalCompositeOperation = "color";
  pen.fillStyle = color;
  pen.fillRect(0, 0, sheet.width, sheet.height);
  pen.globalCompositeOperation = "destination-in";
  pen.drawImage(image, 0, 0);
  return sheet;
}

/** Un symbole de mana d'une autre couleur : son dessin noir reste noir. */
function tinted(image: HTMLImageElement | HTMLCanvasElement, color: string): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = 200;
  sheet.height = 200;
  const pen = sheet.getContext("2d");
  if (!pen) return sheet;
  pen.drawImage(image, 0, 0, 200, 200);
  for (const [mode, fill] of [
    ["saturation", "#808080"],
    ["color-dodge", "#333333"],
    ["multiply", color],
  ] as const) {
    pen.globalCompositeOperation = mode;
    pen.fillStyle = fill;
    pen.fillRect(0, 0, 200, 200);
  }
  pen.globalCompositeOperation = "destination-in";
  pen.drawImage(image, 0, 0, 200, 200);
  return sheet;
}

/** Notre pinceau, devant le nom de l'artiste. */
function brush(ctx: CanvasRenderingContext2D, x: number, baseline: number) {
  ctx.save();
  ctx.translate(x, baseline - 12);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(17, -7);
  ctx.quadraticCurveTo(33, -16, 48, 0);
  ctx.quadraticCurveTo(33, 15, 17, 7);
  ctx.lineTo(0, 9);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Le fond sur lequel s'écrit chaque texte. */
const BEHIND: Partial<Record<Part, Part>> = {
  name: "nameBar",
  type: "typeBar",
  stats: "statsBox",
  text: "textBox",
};
/** Où que la personne ait mis la mention, l'image finale la garde lisible, et sur la carte. */
function finalNotice(style: PartStyle, box: Box): PartStyle {
  const scale = Math.max(70, style.scale);
  const within = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  return {
    ...style,
    scale,
    opacity: Math.max(70, style.opacity),
    x: within(style.x, 20 - box.x, SCENE_SIZE.width - 20 - box.x - box.width),
    y: within(style.y, -box.y, SCENE_SIZE.height - 20 - box.y - box.height),
  };
}

/** L'illustration déjà traitée : bouger un texte ne refait pas ses effets. */
const treated = new WeakMap<ImageBitmap, { key: string; sheet: HTMLCanvasElement }>();

/** L'illustration dans sa fenêtre, agrandie nettement s'il le faut, avec ses effets. */
function treatedArt(
  art: ImageBitmap,
  window: Box,
  crop: Box,
  scale: number,
  {
    isShort,
    isSoft,
    effects,
  }: { isShort: boolean; isSoft: boolean; effects?: ArtEffects | undefined },
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(window.width * scale);
  canvas.height = Math.round(window.height * scale);
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Dessin impossible");
  ctx.imageSmoothingQuality = "high";
  if (isSoft) {
    const whole = document.createElement("canvas");
    whole.width = art.width;
    whole.height = art.height;
    const source = whole.getContext("2d", { willReadFrequently: true });
    if (!source) throw new Error("Dessin impossible");
    source.drawImage(art, 0, 0);
    const pixels = source.getImageData(0, 0, art.width, art.height);
    const image = new ImageData(enlarged(pixels, crop, { width, height }), width, height);
    // Plus l'image est agrandie, plus ses détails se renforcent.
    const ratio = width / crop.width;
    sharpen(image, Math.min(0.9, 0.3 * ratio), ratio);
    ctx.putImageData(image, 0, 0);
  } else {
    ctx.save();
    ctx.scale(width / window.width, height / window.height);
    const place = { ...window, x: 0, y: 0 };
    if (isShort) paintSmallArt(ctx, art, place, crop);
    else
      ctx.drawImage(art, crop.x, crop.y, crop.width, crop.height, 0, 0, place.width, place.height);
    ctx.restore();
  }
  if (hasEffects(effects)) {
    const image = ctx.getImageData(0, 0, width, height);
    applyEffects(image, effects, scale);
    ctx.putImageData(image, 0, 0);
  }
  return canvas;
}

/** Dessine la carte. La taille du canevas ne change que la finesse, jamais la mise en page. */
export function paintScene(
  canvas: HTMLCanvasElement,
  typed: Scene,
  art: ImageBitmap | null,
  assets: SceneAssets,
  labels: { type: string; notice: string },
  /** `isFinal` : l'image exportée, où la mention se lit toujours. `only` : un double, sur la carte déjà dessinée. */
  { isFinal = false, only = null }: { isFinal?: boolean; only?: Part | null } = {},
): PaintReport {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Dessin impossible");
  /** La feuille en cours : la carte, ou une feuille à part pour un élément à demi transparent. */
  let ctx = context;
  const scene = { ...typed };
  for (const key of ["name", "secondName", "typeText", "rules", "flavor", "artist"] as const)
    scene[key] = printedText(typed[key]);
  ctx.setTransform(canvas.width / SCENE_SIZE.width, 0, 0, canvas.height / SCENE_SIZE.height, 0, 0);
  // Un bord masqué laisse voir ce qu'il y a dessous, pas le dessin d'avant.
  if (!only) ctx.clearRect(0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
  ctx.imageSmoothingQuality = "high";
  const material = frameMaterial(scene);
  const isFull = isOverArt(scene);
  const isToken = scene.layout === "token";
  /** Sur un fond que la personne a colorié, l'encre qui s'y lit le mieux. */
  const inkOn = (part: Part): string | null => {
    const behind = BEHIND[part];
    if (!behind || !isShown(behind)) return null;
    const { color } = partStyle(scene, behind);
    const isBare = behind !== "textBox" && !isFull && isOldEra(partEra(scene, behind));
    if (!color || isBare) return null;
    return luminance(...hexToRgb(color)) > 0.18 ? INK : "#ffffff";
  };
  /** Claire sur une grande illustration et sur les premiers cadres, sauf dans le fond du texte. */
  const inkOf = (part: Part) =>
    partStyle(scene, part).color ??
    inkOn(part) ??
    (isDarkPart(scene, part) || (!isFull && part !== "text" && isOldEra(partEra(scene, part)))
      ? "#ffffff"
      : INK);
  const isShown = (part: Part) => isPresent(scene, part) && !partStyle(scene, part).isHidden;

  const font = (
    size: number,
    { title = false, italic = false, face = null as string | null } = {},
  ) => {
    ctx.font = `${italic ? "italic " : ""}${size}px "${face ?? (title ? TITLE : FONT)}"`;
  };
  const faceOf = (part: Part) => partStyle(scene, part).font;
  /** Une taille choisie reste exacte ; sinon le texte se réduit pour tenir. */
  const sizesOf = <Sizes extends { max: number; min: number }>(part: Part, sizes: Sizes): Sizes => {
    const { size } = partStyle(scene, part);
    return size ? { ...sizes, max: size, min: size } : sizes;
  };
  /** Le contour de ces lettres, tracé avant elles. */
  const outlined = (part: Part, text: string, x: number, y: number) => {
    const { outline, outlineWidth } = partStyle(scene, part);
    if (!outline) return;
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.lineJoin = "round";
    ctx.lineWidth = outlineWidth * 2;
    ctx.strokeStyle = outline;
    ctx.strokeText(text, x, y);
    ctx.restore();
  };
  const measure: Measure = ({ text, italic, symbol, loyalty }, size) => {
    if (loyalty) return size * 1.55;
    if (symbol && assets.get(text.toUpperCase())) return size * 0.86;
    font(size, { italic, face: faceOf("text") });
    return ctx.measureText(text).width * WIDE;
  };
  const symbol = (code: string, x: number, y: number, size: number, tint: string | null = null) => {
    const image = assets.get(code.toUpperCase());
    if (!image) return;
    if (tint) {
      ctx.drawImage(tinted(image, tint), x, y, size, size);
      return;
    }
    ctx.drawImage(image, x, y, size, size);
  };
  /** Notre écusson de loyauté : un pavé sombre, pointu du côté où la loyauté va. */
  const shield = (text: string, x: number, baseline: number, size: number) => {
    const width = size * 1.45;
    const top = baseline - size * 0.78;
    const bottom = baseline + size * 0.16;
    const tip = size * 0.16;
    const middle = x + width / 2;
    ctx.beginPath();
    ctx.moveTo(x, top);
    if (text.startsWith("+")) ctx.lineTo(middle, top - tip);
    ctx.lineTo(x + width, top);
    ctx.lineTo(x + width, bottom);
    if (text.startsWith("−")) ctx.lineTo(middle, bottom + tip);
    ctx.lineTo(x, bottom);
    ctx.closePath();
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.lineWidth = Math.max(2, size * 0.05);
    ctx.strokeStyle = material.high;
    ctx.stroke();
    font(size * 0.8, { title: true });
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.fillText(text, middle, baseline - size * 0.04);
    ctx.textAlign = "left";
  };
  /** La clarté moyenne sous un texte, comparée à celle de l'encre (règle WCAG, grand texte : 3). */
  let isReadable = true;
  const checkContrast = (part: Part, box: Box) => {
    const { x, y, width, height } = uprightBox(scene, box);
    // Un fond d'origine assez opaque suffit toujours : rien à mesurer.
    if (scene.veil >= 70 && Object.keys(scene.parts).length === 0) return;
    const scale = canvas.width / SCENE_SIZE.width;
    const style = partStyle(scene, part);
    const { data } = ctx.getImageData(
      (x + style.x) * scale,
      (y + style.y) * scale,
      width * scale,
      height * scale,
    );
    let sum = 0;
    let count = 0;
    for (let index = 0; index < data.length; index += 4 * 37) {
      sum += luminance(data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0);
      count += 1;
    }
    const behind = sum / count;
    const written = luminance(...hexToRgb(inkOf(part)));
    const ratio = (Math.max(behind, written) + 0.05) / (Math.min(behind, written) + 0.05);
    if (ratio < 3) isReadable = false;
  };
  /** Les lettres claires des premiers cadres portent leur ombre, comme gravées. */
  const engrave = (isLight: boolean) => {
    const scale = ctx.canvas.width / SCENE_SIZE.width;
    ctx.shadowColor = isLight ? "rgb(0 0 0 / 85%)" : "transparent";
    ctx.shadowBlur = isLight ? 2 * scale : 0;
    ctx.shadowOffsetX = isLight ? -3 * scale : 0;
    ctx.shadowOffsetY = isLight ? 4 * scale : 0;
  };
  /** La plume d'un titre selon l'époque de l'élément. */
  const penOf = (part: "name" | "type" | "stats" | "artist"): Pen => {
    const isOld = !isFull && isOldEra(partEra(scene, part));
    const face = faceOf(part)
      ? String(faceOf(part))
      : !isOld
        ? part === "stats"
          ? NUMBERS
          : TITLE
        : part === "name"
          ? OLD_TITLE
          : FONT;
    // Le nom d'un jeton s'écrit en petites capitales.
    const caps: CanvasFontVariantCaps = isToken && part === "name" ? "small-caps" : "normal";
    return { face, isOld, narrow: isOld ? 1 : NARROW, caps, italic: false };
  };
  /** Un texte sur une ligne, réduit pour tenir. */
  const line = (
    text: string,
    box: Box,
    sizes: { max: number; min: number },
    color: string,
    { face, isOld, narrow, caps, italic }: Pen,
    align: "left" | "center" = "left",
    /** L'élément qui donne à ces lettres leur contour. */
    part: Part = "text",
  ) => {
    const write = (size: number) => {
      ctx.font = `${italic ? "italic " : ""}${size}px "${face}"`;
      ctx.fontVariantCaps = caps;
    };
    const fitted = fitText(
      (size) => {
        write(size);
        return { height: size, overflows: ctx.measureText(text).width * narrow > box.width };
      },
      Number.POSITIVE_INFINITY,
      { ...sizes, step: 2 },
    );
    write(fitted.size);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    // Trop long, il dépasse : c'est visible, et l'écran le signale.
    ctx.save();
    ctx.translate(
      align === "center" ? box.x + box.width / 2 : box.x,
      box.y + box.height / 2 + fitted.size * 0.33,
    );
    ctx.scale(narrow, 1);
    outlined(part, text, 0, 0);
    engrave(isOld);
    ctx.fillText(text, 0, 0);
    engrave(false);
    // Un trait de la même encre épaissit la lettre, comme à l'impression.
    ctx.lineWidth = isOld ? 0.8 : 1.6;
    ctx.strokeStyle = color;
    ctx.strokeText(text, 0, 0);
    const width = ctx.measureText(text).width * narrow;
    ctx.restore();
    ctx.textAlign = "left";
    return {
      fits: fitted.fits,
      box: {
        x: align === "center" ? box.x + (box.width - width) / 2 : box.x,
        y: box.y + box.height / 2 - fitted.size * 0.53,
        width,
        height: fitted.size,
      },
    };
  };

  const { art: window, name, type, text, stats, credits, notice } = sceneBoxes(scene);
  const placed: Placed[] = [];
  /** Dessine un élément à sa place, puis retient où il est. `paint` peut préciser sa boîte. */
  const put = (
    id: string,
    { x, y, scale, angle: own, opacity }: Omit<Placed, "id" | "box"> & { opacity: number },
    box: Box,
    paint: () => Box | undefined,
    /** Un élément d'une bataille : sa boîte est sur la feuille couchée. */
    isTurned = false,
  ) => {
    const angle = isTurned ? own - 90 : own;
    const card = ctx;
    if (opacity < 100) {
      const apart = document.createElement("canvas");
      apart.width = canvas.width;
      apart.height = canvas.height;
      const other = apart.getContext("2d");
      if (!other) throw new Error("Dessin impossible");
      other.setTransform(card.getTransform());
      other.imageSmoothingQuality = "high";
      ctx = other;
    }
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const spot = isTurned ? uprightPoint(scene, middle) : middle;
    ctx.save();
    ctx.translate(spot.x + x, spot.y + y);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.scale(scale / 100, scale / 100);
    ctx.translate(-middle.x, -middle.y);
    const drawn = paint() ?? box;
    ctx.restore();
    if (ctx !== card) {
      card.save();
      card.globalAlpha = opacity / 100;
      card.drawImage(ctx.canvas, 0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
      card.restore();
      ctx = card;
    }
    // La boîte dessinée peut être décentrée : son déplacement suit le même tour et la même échelle.
    const offX = ((drawn.x + drawn.width / 2 - middle.x) * scale) / 100;
    const offY = ((drawn.y + drawn.height / 2 - middle.y) * scale) / 100;
    const turn = (angle * Math.PI) / 180;
    const atX = spot.x + x + offX * Math.cos(turn) - offY * Math.sin(turn);
    const atY = spot.y + y + offX * Math.sin(turn) + offY * Math.cos(turn);
    placed.push({
      id,
      box: drawn,
      x: atX - drawn.x - drawn.width / 2,
      y: atY - drawn.y - drawn.height / 2,
      scale,
      angle,
    });
  };

  const badges: Array<[Box, () => undefined]> = [];
  function badge(box: Box, draw: () => void) {
    if (badges.length >= BADGES.length) {
      draw();
      return;
    }
    badges.push([
      box,
      () => {
        draw();
        return undefined;
      },
    ]);
  }
  /** Les capacités d'un planeswalker : une bande par capacité, son coût pendu à gauche. */
  function abilities(paragraphs: TextWord[][]): boolean {
    const rows = paragraphs.map((words) => {
      const cost = words[0]?.[0]?.loyalty ? words[0][0].text : null;
      return { cost, words: cost ? words.slice(1) : words, left: cost ? 98 : MARGIN };
    });
    const room = text.height - (scene.stats || isShown("stamp") ? 70 : 30);
    const fitted = fitText(
      (size) => {
        const placed = rows.map((row) => {
          const body = layoutText([row.words], size, text.width - row.left - MARGIN, measure);
          return { ...row, ...body, height: Math.max(body.height, row.cost ? 108 : 0) };
        });
        // La dernière ligne s'arrête avant l'écusson de loyauté, ou passe au-dessus.
        const last = placed.at(-1);
        const end = text.x + (last?.left ?? 0) + (last?.lines.at(-1)?.width ?? 0);
        const isUnder = scene.stats !== "" && end > stats.x - 14;
        return {
          placed,
          height: placed.reduce((sum, { height }) => sum + height + size * 0.3, isUnder ? 50 : 0),
          overflows: placed.some(({ overflows }) => overflows),
        };
      },
      room,
      sizesOf("text", { max: 66, min: 44, step: 2 }),
    );
    const { size, placed } = fitted;
    // La place qui reste se partage entre les capacités.
    const gap = size * 0.3 + Math.max(0, (room - fitted.height) / placed.length);
    let top = text.y + 8;
    for (const [index, { cost, lines: body, height, left }] of placed.entries()) {
      const isLast = index === placed.length - 1;
      const bottom = isLast ? text.y + text.height : top + height + gap;
      if (index % 2 === 1) {
        ctx.fillStyle = isFull ? "rgb(255 255 255 / 9%)" : "rgb(60 46 58 / 13%)";
        ctx.fillRect(text.x, top, text.width, bottom - top);
      }
      const middle = top + (height + gap) / 2;
      const tall = (body.at(-1)?.y ?? 0) + size * 1.08;
      lines(body, text.x + left, middle - tall / 2, size);
      if (cost)
        badge({ x: 76, y: middle - 54, width: 146, height: 108 }, () => costBadge(cost, middle));
      top += height + gap;
    }
    return fitted.fits;
  }
  function costBadge(cost: string, middle: number) {
    const badge = { x: 76, y: middle - 54, width: 146, height: 108 };
    const shape = costShield(badge, cost);
    ctx.save();
    ctx.shadowColor = "rgb(0 0 0 / 70%)";
    ctx.shadowBlur = (14 * canvas.width) / SCENE_SIZE.width;
    ctx.shadowOffsetY = (5 * canvas.width) / SCENE_SIZE.width;
    metal(ctx, shape, badge);
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke(shape);
    ctx.fillStyle = WELL;
    ctx.fill(
      costShield(
        { x: badge.x + 11, y: badge.y + 11, width: badge.width - 22, height: badge.height - 22 },
        cost,
      ),
    );
    // Le chiffre se centre dans le corps de l'écusson, sans sa pointe.
    const shift = cost.startsWith("+") ? 9 : cost.startsWith("−") ? -9 : 0;
    font(62, { title: true });
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(cost, badge.x + badge.width / 2, middle + shift + 21);
    ctx.textAlign = "left";
    font(60);
    ctx.fillStyle = inkOf("text");
    ctx.fillText(":", badge.x + badge.width + 14, middle + 17);
  }

  const isWide = isExtended(scene);
  const inset = isFull || isWide ? 0 : 4;
  const paintArt = (): Box | undefined => {
    if (isWide && !isFading) return fadeArt();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(
      window.x + inset,
      window.y + inset,
      window.width - 2 * inset,
      window.height - 2 * inset,
      isToken
        ? [24, 24, 110, 110]
        : isSideways(scene)
          ? [24, 24, 24, 150]
          : isFull
            ? scene.isBorderless
              ? [0, 0, 120, 120]
              : 24
            : 0,
    );
    ctx.clip();
    const place = [window.x, window.y, window.width, window.height] as const;
    if (art) {
      const crop = artCrop(art, window, scene.art);
      const isShort =
        crop.x < -1 ||
        crop.y < -1 ||
        crop.x + crop.width > art.width + 1 ||
        crop.y + crop.height > art.height + 1;
      const scale = canvas.width / SCENE_SIZE.width;
      const isSoft = isFinal && !isShort && crop.width < window.width * scale;
      const { effects } = scene.art;
      if (isSoft || hasEffects(effects)) {
        const key = JSON.stringify([window, crop, scale, isSoft, effects]);
        let sheet = treated.get(art);
        if (sheet?.key !== key) {
          sheet = {
            key,
            sheet: treatedArt(art, window, crop, scale, { isShort, isSoft, effects }),
          };
          treated.set(art, sheet);
        }
        ctx.drawImage(sheet.sheet, ...place);
      } else if (isShort) paintSmallArt(ctx, art, window, crop);
      else ctx.drawImage(art, crop.x, crop.y, crop.width, crop.height, ...place);
    } else {
      const fill = ctx.createLinearGradient(0, window.y, 0, window.y + window.height);
      fill.addColorStop(0, material.low);
      fill.addColorStop(1, "#15111a");
      ctx.fillStyle = fill;
      ctx.fillRect(...place);
    }
    const { color } = partStyle(scene, "art");
    if (color) {
      // Une seule teinte : les ombres et les lumières restent celles de l'image.
      ctx.globalCompositeOperation = "color";
      ctx.fillStyle = color;
      ctx.fillRect(...place);
    }
    ctx.restore();
    return undefined;
  };
  let isFading = false;
  /** Une illustration étendue se fond, en haut et en bas, dans la matière du cadre et dans le bord. */
  function fadeArt(): undefined {
    const card = ctx;
    const apart = document.createElement("canvas");
    apart.width = canvas.width;
    apart.height = canvas.height;
    const other = apart.getContext("2d");
    if (!other) throw new Error("Dessin impossible");
    const scale = canvas.width / SCENE_SIZE.width;
    other.scale(scale, scale);
    other.imageSmoothingQuality = "high";
    ctx = other;
    isFading = true;
    paintArt();
    isFading = false;
    ctx = card;
    const end = window.y + window.height;
    const fade = other.createLinearGradient(0, window.y, 0, end);
    const at = (size: number) => size / window.height;
    for (const [stop, alpha] of [
      [0, 0],
      [at(50), 1],
      [1 - at(95), 1],
      [1 - at(10), 0],
    ] as const)
      fade.addColorStop(stop, `rgb(0 0 0 / ${alpha * 100}%)`);
    other.globalCompositeOperation = "destination-in";
    other.fillStyle = fade;
    other.fillRect(0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
    ctx.drawImage(apart, 0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
    return undefined;
  }

  // En-tête : le coût à droite, le nom dans la place qui reste.
  const cost = parseManaCost(readCost(scene.cost) ?? "") ?? [];
  const symbolSize = Math.min(72, 620 / Math.max(1, cost.length) - 6);
  const costWidth = isPresent(scene, "cost") ? cost.length * (symbolSize + 6) : 0;
  // La flèche d'un verso prend le bout droit du bandeau.
  const costEnd = name.x + name.width - (isShown("sideMark") && scene.sideMark === "back" ? 96 : 0);
  const costBox = {
    x: costEnd - 28 - costWidth,
    y: name.y + (name.height - symbolSize) / 2,
    width: costWidth,
    height: symbolSize,
  };
  const paintCost = () => {
    for (const [index, { code }] of cost.entries()) {
      const x = costEnd - 34 - costWidth + index * (symbolSize + 6) + 6;
      const y = name.y + (name.height - symbolSize) / 2;
      ctx.fillStyle = "#17120f";
      ctx.beginPath();
      ctx.arc(x + symbolSize / 2 - 3, y + symbolSize / 2 + 6, symbolSize / 2, 0, 7);
      ctx.fill();
      symbol(`{${code}}`, x, y, symbolSize, partStyle(scene, "cost").color);
    }
    return undefined;
  };
  const fits = { name: true, type: true, text: true, stats: true };
  const written = (key: keyof typeof fits, { fits: isIn, box }: ReturnType<typeof line>) => {
    fits[key] = isIn;
    return box;
  };
  const setImage = assets.get(SET_MARK) ?? null;
  const symbolBox = {
    x: type.x + type.width - 138,
    y: type.y + type.height / 2 - 34,
    width: 100,
    height: 68,
  };
  if (setImage) {
    // Aussi haut que sur une vraie carte ; un symbole très large rapetisse.
    const size = Math.min(78 / setImage.height, 168 / setImage.width);
    symbolBox.width = setImage.width * size;
    symbolBox.height = setImage.height * size;
    symbolBox.x =
      type.x + type.width - (isOldEra(partEra(scene, "typeBar")) ? 50 : 30) - symbolBox.width;
    symbolBox.y = type.y + (type.height - symbolBox.height) / 2;
  }

  // Règles, filet, puis texte d'ambiance : un seul corps pour tous.
  const allRules = readCardText(scene.rules, { loyalty: hasLoyalty(scene) });
  const flavor = readCardText(scene.flavor, { italic: true });
  /** Les lignes d'un texte, à partir de ce coin. */
  const lines = (
    placed: TextLine[],
    left: number,
    from: number,
    size: number,
    /** La largeur où chaque ligne se centre. 0 : à gauche. */
    width = 0,
    ink = inkOf("text"),
  ) => {
    // Tous les contours d'abord : aucun ne mord sur la lettre d'à côté.
    if (partStyle(scene, "text").outline)
      for (const { pieces, y, width: wide } of placed)
        for (const piece of pieces) {
          if (piece.loyalty || (piece.symbol && assets.get(piece.text.toUpperCase()))) continue;
          font(size, { italic: piece.italic, face: faceOf("text") });
          ctx.save();
          ctx.translate(left + (width && (width - wide) / 2) + piece.x, from + y + size * 0.82);
          ctx.scale(WIDE, 1);
          outlined("text", piece.text, 0, 0);
          ctx.restore();
        }
    for (const { pieces, y, width: wide } of placed) {
      const shift = width && (width - wide) / 2;
      for (const piece of pieces) {
        const x = left + shift + piece.x;
        const baseline = from + y + size * 0.82;
        if (piece.loyalty) {
          shield(piece.text, x, baseline, size);
          continue;
        }
        if (piece.symbol && assets.get(piece.text.toUpperCase())) {
          symbol(piece.text, x + size * 0.03, baseline - size * 0.69, size * 0.8);
          continue;
        }
        font(size, { italic: piece.italic, face: faceOf("text") });
        ctx.fillStyle = ink;
        ctx.save();
        ctx.translate(x, baseline);
        ctx.scale(WIDE, 1);
        ctx.fillText(piece.text, 0, 0);
        ctx.restore();
      }
    }
  };
  /** Une saga : un ruban à gauche, et un hexagone par chapitre en face de son texte. */
  function chapters(
    rows: NonNullable<ReturnType<typeof sagaChapters>>,
    text: Box,
    color?: string,
  ): boolean {
    const tail = 80;
    const room = text.height - 34;
    const fitted = fitText(
      (size) => {
        const placed = rows.map(({ numbers, text: words }) => {
          const left = numbers.length > 0 ? 88 : MARGIN;
          const body = layoutText(readCardText(words), size, text.width - left - 24, measure);
          const height = Math.max(body.height, chapterHeight(numbers.length));
          return { numbers, left, body, height };
        });
        return {
          placed,
          height: placed.reduce((sum, { height }) => sum + height + size * 0.5, 0),
          overflows: placed.some(({ body }) => body.overflows),
        };
      },
      room,
      sizesOf("text", { max: 62, min: 38, step: 2 }),
    );
    const { size, placed } = fitted;
    const gap = size * 0.5 + Math.max(0, (room - fitted.height) / placed.length);
    let top = text.y + 17;
    const spots = placed.map((row) => {
      const spot = { ...row, top, middle: top + (row.height + gap) / 2 };
      top += row.height + gap;
      return spot;
    });
    const first = spots.find(({ numbers }) => numbers.length > 0);
    const last = spots.findLast(({ numbers }) => numbers.length > 0);
    const rail = text.x - 48;
    if (first && last) {
      const half = chapterHeight(last.numbers.length) / 2;
      const end = Math.min(last.middle + half + 30, text.y + text.height - tail);
      ribbon(ctx, rail, first.top, end, color);
    }
    for (const { numbers, left, body, top: start, middle } of spots) {
      if (numbers.length > 0) groove(ctx, rail + 94, text.x + text.width, start);
      lines(body.lines, text.x + left, middle - body.height / 2, size);
      for (const [index, number] of numbers.entries()) {
        const shift = (index - (numbers.length - 1) / 2) * chapterHeight(1);
        badge({ x: rail - 10, y: middle + shift - 55, width: 110, height: 110 }, () =>
          chapterMark(ctx, number, rail + 45, middle + shift, `68px "${TITLE}"`),
        );
      }
    }
    return fitted.fits;
  }
  /** Un texte au milieu d'une boîte, seul. Renvoie s'il tient. */
  const middled = (words: string, box: Box, sizes: { max: number; min: number }, width = 0) => {
    const read = readCardText(words);
    const fitted = fitText(
      (size) => layoutText(read, size, box.width, measure),
      box.height,
      sizesOf("text", { ...sizes, step: 2 }),
    );
    const start = box.y + Math.max(0, (box.height - fitted.height) / 2);
    lines(fitted.lines, box.x, start, fitted.size, width);
    return fitted.fits;
  };
  /** Une classe : ses textes, et la barre de chaque niveau entre eux. */
  function levels(rows: NonNullable<ReturnType<typeof classLevels>>): boolean {
    const height = 82;
    const room = text.height - 40 - (rows.length - 1) * height;
    const read = rows.map((row) => ({ ...row, words: readCardText(row.text) }));
    const fitted = fitText(
      (size) => {
        const bodies = read.map(({ words }) =>
          layoutText(words, size, text.width - 2 * MARGIN - 8, measure),
        );
        return {
          bodies,
          height: bodies.reduce((sum, body) => sum + body.height + size * 0.5, 0),
          overflows: bodies.some((body) => body.overflows),
        };
      },
      room,
      sizesOf("text", { max: 64, min: 36, step: 2 }),
    );
    const { size, bodies } = fitted;
    const gap = size * 0.5 + Math.max(0, (room - fitted.height) / bodies.length);
    const title = { ...penOf("type"), face: TITLE, isOld: false, narrow: NARROW };
    const fill = mixed(material.bar, "#ffffff", 0.25);
    const ink = inkOf("text");
    let top = text.y + 20;
    for (const [index, body] of bodies.entries()) {
      const { cost = "", label = "" } = read[index] ?? {};
      if (label) {
        const y = top;
        badge({ ...text, y, height }, () => {
          levelBar(ctx, { ...text, y, height }, { fill, edge: INK });
          const codes = cost.match(/\{[^{}]+\}/g) ?? [];
          for (const [at, code] of codes.entries())
            symbol(code, text.x + MARGIN + at * 52, y + 18, 50);
          font(54);
          ctx.fillStyle = ink;
          ctx.fillText(":", text.x + MARGIN + codes.length * 52 + 6, y + 58);
          const right = { ...text, y: y + 2, height, width: text.width - MARGIN };
          const words = { ...right, x: text.x + text.width / 2, width: text.width / 2 - MARGIN };
          const sizes = { max: 54, min: 34 };
          const { box } = line(label, { ...words, y: -9999 }, sizes, ink, title);
          line(label, { ...words, x: words.x + words.width - box.width }, sizes, ink, title);
        });
        top += height;
      }
      lines(body.lines, text.x + MARGIN + 4, top + gap / 2, size);
      top += body.height + gap;
      // Le rappel de la première ligne se détache par un trait gravé.
      const [first] = read[index]?.text.split("\n") ?? [];
      if (index === 0 && first?.startsWith("(")) {
        const under = layoutText(readCardText(first), size, text.width - 2 * MARGIN - 8, measure);
        const y = top - body.height - gap / 2 + under.height + size * 0.16;
        groove(ctx, text.x + 10, text.x + text.width - 10, y);
      }
    }
    return fitted.fits;
  }
  /** Une montée de niveau : chaque bande a son étiquette, son texte et sa force. */
  function specialPlate(path: Path2D) {
    ctx.save();
    ctx.shadowColor = "rgb(0 0 0 / 65%)";
    ctx.shadowOffsetY = canvas.width / 200;
    ctx.shadowBlur = canvas.width / 120;
    ctx.fillStyle = mixed(material.bar, "#ffffff", 0.26);
    ctx.fill(path);
    ctx.restore();
    ctx.strokeStyle = material.line;
    ctx.lineWidth = 5;
    ctx.stroke(path);
  }
  function bands(rows: NonNullable<ReturnType<typeof levelBands>>): boolean {
    const title = { ...penOf("type"), face: TITLE, isOld: false, narrow: NARROW };
    const ink = inkOf("text");
    const fits = rows.map(({ word, range, stats: power, text: words, box, tag, power: plate }) => {
      if (range) {
        badge(tag, () => {
          const { x, y, width, height } = tag;
          const arrow = new Path2D();
          arrow.moveTo(x, y);
          arrow.lineTo(x + width - height / 2, y);
          arrow.lineTo(x + width, y + height / 2);
          arrow.lineTo(x + width - height / 2, y + height);
          arrow.lineTo(x, y + height);
          arrow.closePath();
          specialPlate(arrow);
          const label = { ...tag, width: tag.width - tag.height * 0.3 };
          const high = tag.height * 0.3;
          line(
            word.toUpperCase(),
            { ...label, y: tag.y + 12, height: high },
            { max: 34, min: 20 },
            ink,
            title,
            "center",
          );
          const under = { ...label, y: tag.y + 12 + high, height: tag.height - high - 18 };
          line(range, under, { max: 66, min: 34 }, ink, title, "center");
        });
        if (power)
          badge(plate, () => {
            specialPlate(bar(plate));
            const inside = { ...plate, x: plate.x + 16, width: plate.width - 32 };
            line(
              power,
              inside,
              { max: 77, min: 44 },
              ink,
              { ...penOf("stats"), isOld: false },
              "center",
            );
          });
      }
      const left = range ? tag.x + tag.width + 18 : box.x + MARGIN;
      const right = (power ? plate.x : box.x + box.width) - 14;
      const room = { x: left, y: box.y + 14, width: right - left, height: box.height - 28 };
      return middled(words, room, { max: 62, min: 34 });
    });
    return fits.every(Boolean);
  }
  /** Une aventure : son sort sur la page de gauche, la créature sur celle de droite. */
  function book({ name, cost, type: kind, text: words, main }: Adventure): boolean {
    const fold = text.x + 630;
    const { line: edge, low } = material;
    const ink = luminance(...hexToRgb(edge)) < 0.25 ? edge : mixed(low, "#000000", 0.3);
    openBook(ctx, text, fold, {
      name: mixed(ink, "#ffffff", 0.14),
      type: mixed(ink, "#000000", 0.04),
    });
    const title = { ...penOf("type"), face: TITLE, isOld: false, narrow: NARROW };
    const codes = cost.match(/\{[^{}]+\}/g) ?? [];
    const costs = fold - 24 - codes.length * 62;
    badge({ x: costs, y: text.y + 17, width: codes.length * 62, height: 58 }, () => {
      for (const [index, code] of codes.entries())
        symbol(code, costs + index * 62, text.y + 17, 58);
    });
    const left = text.x + MARGIN;
    const names = { x: left, y: text.y + 2, width: costs - left - 16, height: 90 };
    const kinds = { x: left, y: text.y + 94, width: fold - left - 30, height: 92 };
    const sizes = { max: 62, min: 36 };
    const bars = [
      line(name, names, sizes, "#ffffff", title),
      line(kind, kinds, sizes, "#ffffff", title),
    ];
    /** Un texte au milieu de sa page. Renvoie s'il tient. */
    const page = (rules: string, flavor: string, box: Box) => {
      const [above, below] = [readCardText(rules), readCardText(flavor, { italic: true })];
      const gap = above.length > 0 && below.length > 0 ? 40 : 0;
      const fitted = fitText(
        (size) => {
          const one = layoutText(above, size, box.width, measure);
          const two = layoutText(below, size, box.width, measure, 0);
          return {
            one,
            two,
            height: one.height + gap + two.height,
            overflows: one.overflows || two.overflows,
          };
        },
        box.height,
        sizesOf("text", { max: 62, min: 38, step: 2 }),
      );
      const { size, one, two } = fitted;
      const start = box.y + Math.max(0, (box.height - fitted.height) / 2);
      lines(one.lines, box.x, start, size);
      if (gap) groove(ctx, box.x, box.x + box.width, start + one.height + gap / 2);
      lines(two.lines, box.x, start + one.height + gap, size);
      return fitted.fits;
    };
    const end = text.y + text.height - 40;
    const top = text.y + 212;
    const isIn = page(words, "", { x: left, y: top, width: fold - left - 30, height: end - top });
    const right = { x: fold + 44, width: text.x + text.width - fold - 64 };
    const height = end - text.y - 30 - (scene.stats ? 50 : 0);
    const isBeside = page(main, scene.flavor, { ...right, y: text.y + 30, height });
    return isIn && isBeside && bars.every(({ fits }) => fits);
  }
  const paintText = () => {
    badges.length = 0;
    const adventure = adventureOf(scene);
    if (adventure) {
      fits.text = book(adventure);
      return undefined;
    }
    const climb = levelBands(scene);
    if (climb) {
      fits.text = bands(climb);
      return undefined;
    }
    const steps = classLevels(scene);
    if (steps) {
      fits.text = levels(steps);
      return undefined;
    }
    const panels = sagaPanels(scene);
    const saga = panels ? null : sagaChapters(scene);
    if (saga) {
      fits.text = chapters(saga, text);
      return { ...text, x: text.x - 55, width: text.width + 55 };
    }
    if (isWalker(scene)) {
      fits.text = abilities([...allRules, ...flavor]);
      return undefined;
    }
    /** Une créature-saga n'a sous son type que ce qui suit ses chapitres. */
    const rules = panels ? readCardText(panels.rest) : allRules;
    let isIn = true;
    if (panels) {
      const { intro, strip, rows, panel } = panels;
      isIn = chapters(rows, panel, material.line);
      const inside = { ...strip, x: strip.x + 24, width: strip.width - 48 };
      if (intro) isIn = middled(intro, inside, { max: 66, min: 36 }) && isIn;
    }
    const width = text.width - 2 * MARGIN;
    const hasOther = isShown("otherFace");
    const other = otherFaceBox(scene);
    const room = text.height - 54 - (hasOther && isModalSide(scene.sideMark) ? 70 : 0);
    const firstLine = (height: number) => text.y + 24 + Math.max(0, (room - height) / 2);
    /** Comme sur une vraie carte, la dernière ligne peut passer à côté de la force, pas dessous. */
    const isUnderStats = (placed: TextLine[], from: number, size: number) =>
      placed.some(({ y, width: wide }) => {
        const [top, bottom, right] = [from + y, from + y + size * 0.9, text.x + MARGIN + wide];
        return (
          (scene.stats !== "" && bottom > stats.y && right > stats.x - 14) ||
          // Ni sous le rappel de l'autre face.
          (hasOther &&
            !isModalSide(scene.sideMark) &&
            bottom > other.y &&
            top < other.y + other.height &&
            right > other.x - 14)
        );
      });
    const gap = rules.length > 0 && flavor.length > 0 ? 46 : 0;
    /** Le texte contourne le rappel de l'autre face, et l'étoile d'une bataille. */
    const corners = [
      ...(hasOther && !isModalSide(scene.sideMark) ? [other] : []),
      ...(isSideways(scene) && scene.stats !== "" ? [stats] : []),
    ];
    const roomAt = (from: number, size: number) => (y: number) =>
      corners.reduce(
        (least, box) =>
          from + y + size * 0.9 > box.y && from + y < box.y + box.height
            ? Math.min(least, box.x - 15 - text.x - MARGIN)
            : least,
        width,
      );
    const fitted = fitText(
      (size) => {
        const compose = (from: number) => {
          const top = layoutText(rules, size, roomAt(from, size), measure);
          // Une citation et son auteur se suivent, sans espace entre eux.
          const under = from + top.height + gap;
          const bottom = layoutText(flavor, size, roomAt(under, size), measure, 0);
          return { top, bottom, height: top.height + gap + bottom.height };
        };
        let { top, bottom, height } = compose(firstLine(room));
        // La hauteur décide où le texte commence, et donc ce qu'il contourne.
        for (let pass = 0; pass < 3 && corners.length > 0; pass += 1)
          ({ top, bottom, height } = compose(firstLine(height)));
        const from = firstLine(height);
        return {
          top,
          bottom,
          height,
          overflows:
            top.overflows ||
            bottom.overflows ||
            isUnderStats(top.lines, from, size) ||
            isUnderStats(bottom.lines, from + top.height + gap, size),
        };
      },
      room,
      sizesOf("text", { max: panels ? 52 : 70, min: 42, step: 2 }),
    );
    fits.text = fitted.fits && isIn;
    const { size, top, bottom } = fitted;
    // Avant 1997, un texte court se centrait.
    const count = top.lines.length + bottom.lines.length;
    const isCentered =
      isToken || panels ? count === 1 : !isFull && partEra(scene, "text") === "1993" && count < 6;
    const start = firstLine(fitted.height);
    lines(top.lines, text.x + MARGIN, start, size, isCentered ? width : 0);
    // Un trait gravé, qui se perd aux deux bouts : il date des cartes récentes.
    if (gap && (isFull || partEra(scene, "text") === "2015")) {
      const middle = Math.round(start + top.height + gap / 2);
      const fade = (color: string) => {
        const fill = ctx.createLinearGradient(text.x + 40, 0, text.x + text.width - 40, 0);
        fill.addColorStop(0, "transparent");
        fill.addColorStop(0.2, color);
        fill.addColorStop(0.8, color);
        fill.addColorStop(1, "transparent");
        return fill;
      };
      ctx.fillStyle = fade(
        isDarkPart(scene, "text") ? "rgb(255 255 255 / 55%)" : "rgb(40 32 30 / 55%)",
      );
      ctx.fillRect(text.x + 40, middle, text.width - 80, 3);
      ctx.fillStyle = fade(
        isDarkPart(scene, "text") ? "rgb(0 0 0 / 55%)" : "rgb(255 255 255 / 80%)",
      );
      ctx.fillRect(text.x + 40, middle + 3, text.width - 80, 3);
    }
    lines(bottom.lines, text.x + MARGIN, start + top.height + gap, size, isCentered ? width : 0);
    if (panels) return { ...panels.strip, height: text.y + text.height - panels.strip.y };
    return { ...text, y: start - 10, height: fitted.height + 20 };
  };

  /** Le symbole d'un terrain de base : dans le fond du texte, ou en médaillon sur la ligne de type. */
  const isMedal = scene.layout === "fullArt";
  const basicBox = isMedal
    ? { x: 615, y: type.y + type.height / 2 - 135, width: 270, height: 270 }
    : { ...text, y: text.y + 62, height: Math.max(0, text.height - 124) };
  const paintBasic = (image: HTMLImageElement | HTMLCanvasElement) => () => {
    const color = partStyle(scene, "text").color ?? BASIC_INKS[basicSymbol(scene) ?? ""] ?? INK;
    if (isMedal) {
      const middle = basicBox.y + 135;
      ctx.fillStyle = "#efeae2";
      ctx.beginPath();
      ctx.arc(750, middle, 134, 0, 7);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = "#131114";
      ctx.beginPath();
      ctx.arc(750, middle, 122, 0, 7);
      ctx.fill();
      const inside = { x: 655, y: middle - 95, width: 190, height: 190 };
      bareSymbol(ctx, image, inside, partStyle(scene, "text").color ?? "#f6f3ee", false);
      return undefined;
    }
    bareSymbol(ctx, image, basicBox, color, true);
    const size = Math.min(basicBox.width, basicBox.height);
    return { ...basicBox, x: basicBox.x + (basicBox.width - size) / 2, width: size };
  };

  const baseline = credits.y + credits.height - 8;
  /** L'encre des mentions, selon ce qu'elles ont derrière : le bord récent, ou la matière du cadre. */
  const creditInk = (era: Era) => {
    if (!isFull && isOldEra(era)) return "#ffffff";
    const isOnPlate = scene.era !== "2015" && !isFull && isShown("frame");
    const behind = isOnPlate ? material.base : (partStyle(scene, "border").color ?? "#16120f");
    return luminance(...hexToRgb(behind)) > 0.16 ? INK : "#f1ece6";
  };
  /** Une ligne des mentions, son contour dessous. */
  const inscribe = (part: Part, text: string, x: number, y: number, isGraven = false) => {
    outlined(part, text, x, y);
    engrave(isGraven);
    ctx.fillText(text, x, y);
    engrave(false);
  };
  /** La mention : elle se déplace et se colore, mais l'image finale la porte toujours. */
  const paintNotice = (): Box => {
    const { color, font: face, size: own } = partStyle(scene, "notice");
    const size = own ?? (scene.era === "2015" || isFull ? 36 : 32);
    ctx.fillStyle = color ?? creditInk(scene.era);
    font(isFinal ? Math.max(24, size) : size, { face });
    ctx.textAlign = "right";
    const [right, y] = [notice.x + notice.width, notice.y + notice.height - 8];
    inscribe("notice", labels.notice, right, y, !isFull && isOldEra(scene.era));
    const { width } = ctx.measureText(labels.notice);
    ctx.textAlign = "left";
    return { x: right - width, y: y - size, width, height: size * 1.3 };
  };
  const artistBox = { ...credits, width: 640 };
  const paintArtist = () => {
    const { isOld } = penOf("artist");
    const era = partEra(scene, "artist");
    const { font: face, size: own } = partStyle(scene, "artist");
    ctx.fillStyle = partStyle(scene, "artist").color ?? creditInk(era);
    if (isOld) {
      const text = `Illus. ${scene.artist}`;
      font(own ?? 50, { face });
      const { width } = ctx.measureText(text);
      // Centré à partir de 1997, à gauche avant.
      const x = credits.x + (era === "1997" ? Math.max(0, (credits.width - width) / 2) : 0);
      inscribe("artist", text, x, baseline, true);
      return { x, y: baseline - 42, width, height: 58 };
    }
    brush(ctx, credits.x, baseline);
    font(own ?? 38, { title: true, face });
    ctx.fontVariantCaps = "small-caps";
    inscribe("artist", scene.artist, credits.x + 58, baseline);
    const { width } = ctx.measureText(scene.artist);
    ctx.fontVariantCaps = "normal";
    return { ...artistBox, y: baseline - 38, width: width + 58, height: 50 };
  };

  /** Le vrai nom d'une carte rebaptisée : en italique, au milieu de son bandeau. */
  const paintSecond = (box: Box): Box => {
    const room = { ...box, x: box.x + 75, width: box.width - 150 };
    const pen = {
      face: faceOf("secondName") ?? FONT,
      isOld: false,
      narrow: WIDE,
      caps: "normal",
      italic: true,
    } as const;
    const color = partStyle(scene, "secondName").color ?? "#ffffff";
    const sizes = sizesOf("secondName", { max: 49, min: 28 });
    return line(scene.secondName, room, sizes, color, pen, "center", "secondName").box;
  };

  /** L'autre face, en une étiquette fléchée ou, à droite du texte, par sa force et son endurance. */
  const paintOther = (box: Box) => (): Box | undefined => {
    const own = partStyle(scene, "otherFace").color;
    const { otherFace } = scene;
    const middle = box.y + box.height / 2;
    if (!isModalSide(scene.sideMark)) {
      const { line: edge, paper } = rightSide(scene);
      const right = text.x + text.width;
      // Le filet fait une pointe vers l'autre face.
      const tip = new Path2D();
      tip.moveTo(right - 3, middle - 48);
      tip.lineTo(right + 34, middle - 3);
      tip.lineTo(right - 3, middle + 42);
      ctx.lineJoin = "miter";
      ctx.lineWidth = 24;
      ctx.strokeStyle = INK;
      ctx.stroke(tip);
      ctx.lineWidth = 18;
      ctx.strokeStyle = edge;
      ctx.stroke(tip);
      ctx.fillStyle = isDarkPart(scene, "text")
        ? mixed(paper, "#0e0d11", 0.85)
        : mixed(paper, edge, 0.06);
      ctx.fill(tip);
      ctx.fillRect(right - 8, middle - 44, 8, 84);
      font(partStyle(scene, "otherFace").size ?? 54, { face: faceOf("otherFace") });
      ctx.fillStyle = own ?? (isDarkPart(scene, "text") ? "#b9b4b0" : "#55504f");
      ctx.textAlign = "right";
      inscribe("otherFace", otherFace, right - 14, middle + 16);
      const { width } = ctx.measureText(otherFace);
      ctx.textAlign = "left";
      return { x: right - 14 - width, y: box.y, width, height: box.height };
    }
    const at = otherFace.indexOf("{");
    const kind = (at < 0 ? otherFace : otherFace.slice(0, at)).trim();
    const detail = at < 0 ? "" : otherFace.slice(at).trim();
    const isFront = scene.sideMark === "modalFront";
    const isLand = /\bland\b|terrain/i.test(kind);
    const color = isLand ? "land" : sceneColor({ color: "auto", cost: detail });
    const fill = own ?? tagColor(color, isFront);
    const written = luminance(...hexToRgb(fill)) < (isFront ? 0.45 : 0.3) ? "#ffffff" : INK;
    const { x, y, width, height } = box;
    const tag = new Path2D();
    tag.moveTo(x, middle);
    tag.lineTo(x + 46, y);
    tag.lineTo(x + width - 52, y);
    tag.lineTo(x + width, middle);
    tag.lineTo(x + width - 52, y + height);
    tag.lineTo(x + 46, y + height);
    tag.closePath();
    ctx.lineJoin = "miter";
    ctx.lineWidth = 9;
    ctx.strokeStyle = INK;
    ctx.stroke(tag);
    ctx.fillStyle = fill;
    ctx.fill(tag);
    ctx.fillStyle = written;
    ctx.beginPath();
    ctx.moveTo(x + 17, middle);
    ctx.lineTo(x + 39, middle - 20);
    ctx.lineTo(x + 39, middle + 20);
    ctx.fill();
    const words = readCardText(detail);
    const measured = words.length > 0 ? layoutText(words, 48, 470, measure) : null;
    const wide = Math.max(0, ...(measured?.lines ?? []).map((each) => each.width));
    const end = x + width - 58;
    const room = { x: x + 52, y, width: end - wide - 20 - (x + 52), height };
    const pen = {
      face: faceOf("otherFace") ?? TITLE,
      isOld: false,
      narrow: NARROW,
      caps: "normal",
      italic: false,
    } as const;
    line(kind, room, sizesOf("otherFace", { max: 50, min: 26 }), written, pen, "left", "otherFace");
    if (measured) lines(measured.lines.slice(0, 1), end - wide, middle - 25, 48, 0, written);
    return box;
  };

  /** Un élément de matière, sur sa propre feuille. */
  const frame = (part: FramePart, box: Box) => () => {
    const sheet = framePart(part, scene, canvas.width, assets.get(LOGO) ?? null);
    const size = part === "border" || part === "stamp" ? SCENE_SIZE : sheetSize(scene);
    ctx.drawImage(sheet, 0, 0, size.width, size.height);
    // En pleine taille, neuf feuilles pèsent lourd : chacune rend sa mémoire aussitôt.
    if (canvas.width >= SCENE_SIZE.width) sheet.width = 0;
    return box;
  };
  /** Chaque élément : sa boîte et son dessin. Absent : il n'y a rien à montrer. */
  const pieces = (part: Part): [Box, () => Box | undefined] | null => {
    if (part.startsWith("badge")) {
      // Un symbole peut être isolé ou passer derrière le texte. Mesure sans encrer la carte.
      if (!badges.length) {
        ctx.save();
        ctx.clip(new Path2D());
        paintText();
        ctx.restore();
      }
      return badges[Number(part.slice(5)) - 1] ?? null;
    }
    const inside = (box: Box): Box => ({ ...box, x: box.x + 40, width: box.width - 72 });
    const plate = { x: 60, y: 57, width: 1380, height: isFull ? 1883 : 1823 };
    switch (part) {
      case "border":
        return [WHOLE, frame(part, WHOLE)];
      case "frame":
      case "line":
        return [plate, frame(part, plate)];
      case "crown": {
        const box = { x: 40, y: 40, width: 1420, height: 200 };
        return [box, frame(part, box)];
      }
      case "nameBar":
        return [name, frame(part, name)];
      case "secondBar": {
        const box = secondNameBox(scene);
        return [box, frame(part, box)];
      }
      case "secondName": {
        const box = secondNameBox(scene);
        return scene.secondName.trim() ? [box, () => paintSecond(box)] : null;
      }
      case "sideMark": {
        const { sideMark: mark } = scene;
        const spot = markSpot(scene);
        const size = MARK_RADIUS + 3;
        return mark
          ? [
              { x: spot.x - size, y: spot.y - size, width: 2 * size, height: 2 * size },
              () => {
                drawMark(ctx, mark, spot, partStyle(scene, part).color);
                return undefined;
              },
            ]
          : null;
      }
      case "colorDot": {
        const spot = { x: type.x + 56, y: type.y + type.height / 2 };
        return [
          { x: spot.x - 28, y: spot.y - 28, width: 56, height: 56 },
          () => {
            drawDot(ctx, dotColors(scene), spot, partStyle(scene, part).color);
            return undefined;
          },
        ];
      }
      case "otherFace": {
        const box = otherFaceBox(scene);
        return [box, paintOther(box)];
      }
      case "typeBar":
        return [type, frame(part, type)];
      case "textBox":
        return [text, frame(part, text)];
      case "statsBox":
        return [stats, frame(part, stats)];
      case "stamp":
        return [STAMP_BOX, frame(part, STAMP_BOX)];
      case "art":
        return [window, paintArt];
      case "cost":
        return costWidth ? [costBox, paintCost] : null;
      case "symbol":
        return [
          symbolBox,
          () => {
            const { color } = partStyle(scene, part);
            const set = markOf(scene);
            if (setImage && set)
              setMark(ctx, setImage, symbolBox, markRarity(set, scene.rarity), color);
            else mark(ctx, symbolBox.x + 50, type.y + type.height / 2, scene.rarity, color);
            return undefined;
          },
        ];
      case "text": {
        if (allRules.length + flavor.length > 0) return [text, paintText];
        const code = basicSymbol(scene);
        const image = code && assets.get(code);
        return image ? [basicBox, paintBasic(image)] : null;
      }
      case "artist":
        return scene.artist ? [artistBox, paintArtist] : null;
      case "notice":
        return [notice, paintNotice];
      case "name": {
        const box = inside(name);
        if (isShown("sideMark")) {
          const { x } = markSpot(scene);
          const end = box.x + box.width;
          if (scene.sideMark !== "back") box.x = x + 98;
          box.width = (scene.sideMark === "back" ? x - 84 : end) - box.x;
        }
        const room = { ...box, width: box.width - (costWidth ? costWidth + 24 : 0) };
        // Le nom d'un jeton est au milieu, en petites capitales.
        const paintToken = () => {
          const drawn = line(
            scene.name,
            room,
            sizesOf(part, { max: 88, min: 44 }),
            inkOf(part),
            penOf(part),
            "center",
            part,
          );
          return written(part, drawn);
        };
        return scene.name
          ? [
              name,
              isToken
                ? paintToken
                : () =>
                    written(
                      part,
                      line(
                        scene.name,
                        room,
                        sizesOf(part, { max: 85, min: 44 }),
                        inkOf(part),
                        penOf(part),
                        "left",
                        part,
                      ),
                    ),
            ]
          : null;
      }
      case "type": {
        const x = type.x + (isShown("colorDot") ? 108 : 40);
        const end = isPresent(scene, "symbol") ? symbolBox.x - 12 : type.x + type.width - 32;
        const room = { ...type, x, width: end - x };
        const words = scene.typeText || labels.type;
        // Autour du médaillon : « Terrain de base » à gauche, « Plaine » à droite.
        const [kind, ...rest] = words.split(/\s+[—–:-]\s+/);
        if (isMedal && basicSymbol(scene) && kind && rest.length > 0) {
          const sides = [
            { ...room, width: 590 - x },
            { ...room, x: 940, width: end - 940 },
          ] as const;
          return [
            type,
            () => {
              const sizes = sizesOf(part, { max: 72, min: 40 });
              const write = (text: string, side: Box) =>
                line(text, side, sizes, inkOf(part), penOf(part), "left", part);
              const other = write(rest.join(" "), sides[1]);
              const own = write(kind, sides[0]);
              fits.type = own.fits && other.fits;
              return undefined;
            },
          ];
        }
        return [
          type,
          () => {
            const sizes = sizesOf(part, { max: 72, min: 40 });
            return written(part, line(words, room, sizes, inkOf(part), penOf(part), "left", part));
          },
        ];
      }
      case "stats": {
        const room = { ...stats, x: stats.x + 16, width: stats.width - 32 };
        const color =
          partStyle(scene, part).color ??
          inkOn(part) ??
          (isWalker(scene) || isSideways(scene) ? "#ffffff" : inkOf(part));
        const sizes = sizesOf(part, { max: penOf(part).isOld ? 88 : 77, min: 44 });
        return scene.stats
          ? [
              stats,
              () =>
                written(part, line(scene.stats, room, sizes, color, penOf(part), "center", part)),
            ]
          : null;
      }
      default:
        return null;
    }
  };

  const drawLayer = (layer: Layer): Box | undefined => {
    if (layer.kind === "image") {
      const image = assets.get(layer.image);
      if (!image) return undefined;
      const height = (layer.size * image.height) / image.width;
      if (layer.shape !== "whole") {
        ctx.beginPath();
        const side = Math.min(layer.size, height);
        if (layer.shape === "circle") ctx.arc(0, 0, side / 2, 0, 7);
        else ctx.roundRect(-layer.size / 2, -height / 2, layer.size, height, side * 0.12);
        ctx.clip();
      }
      if (layer.isFlipped) ctx.scale(-1, 1);
      const place = [-layer.size / 2, -height / 2, layer.size, height] as const;
      ctx.drawImage(layer.tint ? recolored(image, layer.tint) : image, ...place);
      return { x: -layer.size / 2, y: -height / 2, width: layer.size, height };
    }
    const rows = printedText(layer.text).split("\n");
    font(layer.size, { title: true, face: layer.font });
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = layer.outlineWidth ? 2 * layer.outlineWidth : Math.max(4, layer.size * 0.09);
    // Le contour prend le ton opposé : le texte se lit sur toute illustration.
    ctx.strokeStyle =
      layer.outline ?? (luminance(...hexToRgb(layer.color)) > 0.35 ? "#0b090d" : "#ffffff");
    ctx.fillStyle = layer.color;
    for (const [index, row] of rows.entries()) {
      const y = (index - (rows.length - 1) / 2) * layer.size * 1.1;
      if (layer.hasOutline) ctx.strokeText(row, 0, y);
      ctx.fillText(row, 0, y);
    }
    const width = Math.max(1, ...rows.map((row) => ctx.measureText(row).width));
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    const height = rows.length * layer.size * 1.1;
    return { x: -width / 2, y: -height / 2, width, height };
  };

  const stack: string[] = only ? [only] : stackOf(scene);
  // Sur l'image finale, la mention passe devant tout.
  if (isFinal && !only) stack.push(...stack.splice(stack.indexOf("notice"), 1));
  for (const id of stack) {
    if (isPart(id) && isCopy(id)) {
      const part = baseOf(id);
      if (partStyle(scene, id).isHidden) continue;
      const extra = paintScene(canvas, asOriginal(typed, id), art, assets, labels, {
        isFinal,
        only: part,
      });
      placed.push(...extra.placed.map((each) => ({ ...each, id })));
      for (const key of ["name", "type", "text", "stats"] as const) fits[key] &&= extra.fits[key];
    } else if (isPart(id)) {
      if (id === "notice" && isFinal && isPresent(scene, id)) {
        put(id, finalNotice(partStyle(scene, id), notice), notice, paintNotice);
        continue;
      }
      // Celui-ci est toujours seul : les doubles sont passés plus haut.
      const part = baseOf(id);
      const piece = isShown(part) ? pieces(part) : null;
      if (!piece) continue;
      // Des lettres claires et ombrées se lisent sur toute matière.
      const isPlain =
        part === "text" || ((part === "name" || part === "type") && !penOf(part).isOld);
      if (isPlain) checkContrast(part, piece[0]);
      const isUpright = ["border", "stamp", "artist", "notice"].includes(part);
      put(id, partStyle(scene, id), ...piece, isSideways(scene) && !isUpright);
    } else {
      const layer = scene.layers.find((each) => each.id === id);
      if (!layer || layer.isHidden) continue;
      // Un calque se dessine autour de son centre.
      const { x, y, angle, opacity } = layer;
      const origin = { x: 0, y: 0, width: 0, height: 0 };
      put(id, { ...PLAIN_PART, x, y, angle, opacity }, origin, () => drawLayer(layer));
    }
  }

  return {
    isReadable,
    fits,
    placed,
    unknown: [...assets].flatMap(([code, image]) => (image ? [] : [code])),
  };
}

/** Le texte tient-il dans le cadre ordinaire ? Un brouillon invisible le mesure. */
export async function fitsFrame(scene: Scene): Promise<boolean> {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = SCENE_SIZE.width / 10;
    canvas.height = SCENE_SIZE.height / 10;
    const assets = await loadSceneAssets(scene);
    return paintScene(canvas, scene, null, assets, { type: "", notice: "" }).fits.text;
  } catch {
    return false;
  }
}

/** L'image finale, à 600 DPI. */
export async function renderScene(
  scene: Scene,
  art: Blob | null,
  labels: Parameters<typeof paintScene>[4],
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = SCENE_SIZE.width;
  canvas.height = SCENE_SIZE.height;
  const assets = await loadSceneAssets(scene);
  const bitmap = art && (await createImageBitmap(art));
  paintScene(canvas, scene, bitmap, assets, labels, { isFinal: true });
  bitmap?.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Rendu impossible")))),
  );
}
