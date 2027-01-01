import {
  fitText,
  layoutText,
  type Measure,
  printedText,
  readCardText,
  type TextLine,
} from "../domain/card-text.ts";
import { hexToRgb, type Layer, rgbToHex } from "../domain/layers.ts";
import { parseManaCost } from "../domain/mana.ts";
import {
  artBox,
  artCrop,
  type Box,
  hasLoyalty,
  readCost,
  SCENE_SIZE,
  type Scene,
  type SceneColor,
  sceneBoxes,
  sceneColor,
  splitColors,
} from "../domain/scene.ts";
import { sitePath } from "./site-path.ts";

/** EB Garamond, libre (OFL). Chargée à l'ouverture de l'éditeur, jamais avant. */
const FONT = "Foundry Card";
const FACES = [
  ["fonts/eb-garamond.woff2", "normal"],
  ["fonts/eb-garamond-italic.woff2", "italic"],
] as const;
let fonts: Promise<unknown> | null = null;
function loadFonts(): Promise<unknown> {
  fonts ??= Promise.all(
    FACES.map(async ([file, style]) => {
      const face = new FontFace(FONT, `url("${sitePath(file)}")`, { style, weight: "400 800" });
      document.fonts.add(await face.load());
    }),
  );
  // Une police manquante changerait la carte en silence : l'échec remonte, et se retente.
  fonts.catch(() => {
    fonts = null;
  });
  return fonts;
}

/** Notre dessin de « engager » : une flèche qui tourne dans un rond. */
const TAP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#cac5c0"/><path d="M28 62a24 24 0 1 1 40 8" fill="none" stroke="#16120f" stroke-width="10"/><path d="M78 56 74 84 52 68z" fill="#16120f"/></svg>`;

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

export type SceneAssets = ReadonlyMap<string, HTMLImageElement | null>;

const pictures = new Map<string, Promise<HTMLImageElement>>();
async function readPicture(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
}

/** Tout ce qu'il faut pour dessiner cette scène : polices, symboles et images posées. */
export async function loadSceneAssets(scene: Scene): Promise<SceneAssets> {
  await loadFonts();
  const text = `${readCost(scene.cost) ?? ""}${scene.rules}${scene.flavor}`.toUpperCase();
  const codes = [...new Set(text.match(/\{[^{}\s]{1,8}\}/g) ?? [])];
  const placed = scene.layers.flatMap((layer) => (layer.kind === "image" ? [layer.image] : []));
  // Une image retirée de la carte ne reste pas en mémoire.
  for (const source of pictures.keys()) if (!placed.includes(source)) pictures.delete(source);
  return new Map(
    await Promise.all([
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

type Palette = { light: string; dark: string; paper: string };
/** Nos propres cadres : aucune texture, aucun tracé d'une carte officielle. */
const PALETTES: Record<SceneColor, Palette> = {
  white: { light: "#efe8cf", dark: "#b3a67d", paper: "#f8f4e6" },
  blue: { light: "#5b9bd0", dark: "#1b4a74", paper: "#e6eff6" },
  black: { light: "#625a68", dark: "#211c26", paper: "#e4dfe2" },
  red: { light: "#d9653f", dark: "#7a2114", paper: "#f7e7de" },
  green: { light: "#63a368", dark: "#204c2b", paper: "#e7f0e3" },
  gold: { light: "#e2c15c", dark: "#86641b", paper: "#f6eed5" },
  artifact: { light: "#b3bdc4", dark: "#566169", paper: "#edf0f1" },
  land: { light: "#b0987b", dark: "#574432", paper: "#f0e9df" },
};
/** Les trois tons d'un cadre, tirés d'une seule couleur : éclaircie, foncée, puis presque blanche. */
function paletteOf(tint: string): Palette {
  const mix = (towards: number, part: number) =>
    rgbToHex(hexToRgb(tint).map((value) => Math.round(value + (towards - value) * part)));
  return { light: mix(255, 0.3), dark: mix(0, 0.5), paper: mix(255, 0.86) };
}
/** La couleur à mi-chemin, pour ce qui ne se partage pas : couronne, écussons. */
const between = (one: string, other: string) => {
  const end = hexToRgb(other);
  return rgbToHex(hexToRgb(one).map((value, index) => Math.round((value + (end[index] ?? 0)) / 2)));
};
const INK = "#19151c";
const linear = (value: number) => ((value / 255 + 0.055) / 1.055) ** 2.4;
const luminance = (red: number, green: number, blue: number) =>
  0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);

export type PaintReport = {
  /** Faux : ce texte ne tient pas, même au plus petit corps lisible. */
  fits: { name: boolean; type: boolean; text: boolean; stats: boolean };
  /** Faux : le texte se confond avec ce qu'il y a derrière. */
  isReadable: boolean;
  /** Symboles écrits entre accolades mais sans dessin. */
  unknown: string[];
};

/** Dessine la carte. La taille du canevas ne change que la finesse, jamais la mise en page. */
export function paintScene(
  canvas: HTMLCanvasElement,
  typed: Scene,
  art: ImageBitmap | null,
  assets: SceneAssets,
  labels: { type: string; credit: string; notice: string },
): PaintReport {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Dessin impossible");
  const ctx = context;
  const scene = { ...typed };
  for (const key of ["name", "typeText", "rules", "flavor", "artist"] as const)
    scene[key] = printedText(typed[key]);
  ctx.setTransform(canvas.width / SCENE_SIZE.width, 0, 0, canvas.height / SCENE_SIZE.height, 0, 0);
  ctx.imageSmoothingQuality = "high";
  const color = sceneColor(scene);
  const split = splitColors(scene);
  const halves: [Palette, Palette] | null =
    color === "custom" && scene.secondTint
      ? [paletteOf(scene.tint), paletteOf(scene.secondTint)]
      : split && [PALETTES[split[0]], PALETTES[split[1]]];
  const palette =
    color !== "custom"
      ? PALETTES[color]
      : paletteOf(scene.secondTint ? between(scene.tint, scene.secondTint) : scene.tint);
  /** Un ton du cadre ; à deux couleurs, il passe de l'une à l'autre au milieu de la carte. */
  const tone = (key: keyof Palette): string | CanvasGradient => {
    if (!halves) return palette[key];
    const fill = ctx.createLinearGradient(0, 0, SCENE_SIZE.width, 0);
    fill.addColorStop(0.35, halves[0][key]);
    fill.addColorStop(0.65, halves[1][key]);
    return fill;
  };
  const isFull = scene.layout === "fullArt";
  const ink = isFull ? "#ffffff" : INK;

  const font = (size: number, { weight = 500, italic = false } = {}) => {
    ctx.font = `${italic ? "italic " : ""}${weight} ${size}px "${FONT}"`;
  };
  const measure: Measure = ({ text, italic, symbol, loyalty }, size) => {
    if (loyalty) return size * 1.55;
    if (symbol && assets.get(text.toUpperCase())) return size * 0.86;
    font(size, { italic });
    return ctx.measureText(text).width;
  };
  const gradient = ({ y, height }: Box, from: string, to: string) => {
    const fill = ctx.createLinearGradient(0, y, 0, y + height);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    return fill;
  };
  const symbol = (code: string, x: number, y: number, size: number) => {
    const image = assets.get(code.toUpperCase());
    if (!image) return;
    ctx.drawImage(image, x, y, size, size);
    // Un cerne fin : un rond gris se perdrait sur un fond clair.
    ctx.lineWidth = Math.max(2, size * 0.035);
    ctx.strokeStyle = "rgb(25 21 28 / 70%)";
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, 7);
    ctx.stroke();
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
    ctx.strokeStyle = palette.light;
    ctx.stroke();
    font(size * 0.8, { weight: 700 });
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.fillText(text, middle, baseline - size * 0.04);
    ctx.textAlign = "left";
  };
  /** Un fond de texte. Son opacité ne touche ni son liseré, ni le texte. */
  const panel = (
    box: Box,
    radius: number,
    fill: string | CanvasGradient,
    opacity = scene.veil / 100,
  ) => {
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.width, box.height, radius);
    ctx.globalAlpha = opacity;
    ctx.fillStyle = isFull ? "#120f16" : fill;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 5;
    ctx.strokeStyle = tone("dark");
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = tone("light");
    ctx.stroke();
  };
  /** La clarté moyenne sous un texte, comparée à celle de l'encre (règle WCAG, grand texte : 3). */
  let isReadable = true;
  const checkContrast = ({ x, y, width, height }: Box) => {
    // Un fond assez opaque suffit toujours : rien à mesurer.
    if (scene.veil >= 70) return;
    const scale = canvas.width / SCENE_SIZE.width;
    const { data } = ctx.getImageData(x * scale, y * scale, width * scale, height * scale);
    let sum = 0;
    let count = 0;
    for (let index = 0; index < data.length; index += 4 * 37) {
      sum += luminance(data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0);
      count += 1;
    }
    const behind = sum / count;
    const written = isFull ? 1 : 0.008;
    const ratio = (Math.max(behind, written) + 0.05) / (Math.min(behind, written) + 0.05);
    if (ratio < 3) isReadable = false;
  };
  /** Un texte sur une ligne, réduit pour tenir. */
  const line = (
    text: string,
    box: Box,
    sizes: { max: number; min: number },
    align: "left" | "center" = "left",
  ) => {
    const fitted = fitText(
      (size) => {
        font(size, { weight: 650 });
        return { height: size, overflows: ctx.measureText(text).width > box.width };
      },
      Number.POSITIVE_INFINITY,
      { ...sizes, step: 2 },
    );
    font(fitted.size, { weight: 650 });
    ctx.fillStyle = ink;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    // Trop long, il dépasse : c'est visible, et l'écran le signale.
    ctx.fillText(
      text,
      align === "center" ? box.x + box.width / 2 : box.x,
      box.y + box.height / 2 + fitted.size * 0.3,
    );
    ctx.textAlign = "left";
    return fitted.fits;
  };

  ctx.fillStyle = "#0b090d";
  ctx.fillRect(0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
  const { frame, name, type, text, stats, credits } = sceneBoxes(scene);
  if (!isFull) {
    ctx.beginPath();
    ctx.roundRect(frame.x, frame.y, frame.width, frame.height, 36);
    ctx.fillStyle = gradient(frame, palette.light, palette.dark);
    if (halves) {
      // Le même dégradé de haut en bas, avec ses deux moitiés fondues l'une dans l'autre.
      ctx.fillStyle = tone("light");
      ctx.fill();
      ctx.fillStyle = gradient(frame, "rgb(0 0 0 / 0%)", "rgb(0 0 0 / 55%)");
    }
    ctx.fill();
  }

  const window = artBox(scene);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(window.x, window.y, window.width, window.height, isFull ? 36 : 6);
  ctx.clip();
  if (art) {
    const crop = artCrop(art, window, scene.art);
    ctx.drawImage(
      art,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      window.x,
      window.y,
      window.width,
      window.height,
    );
  } else {
    ctx.fillStyle = tone("dark");
    ctx.fillRect(window.x, window.y, window.width, window.height);
    ctx.fillStyle = gradient(window, "#15111a00", "#15111a");
    ctx.fillRect(window.x, window.y, window.width, window.height);
  }
  ctx.restore();
  ctx.lineWidth = 6;
  ctx.strokeStyle = isFull ? tone("dark") : INK;
  ctx.beginPath();
  ctx.roundRect(window.x, window.y, window.width, window.height, isFull ? 36 : 6);
  ctx.stroke();

  if (scene.hasCrown) {
    // Notre couronne : cinq pointes, la plus haute au centre, et deux ailes qui tiennent le nom.
    const { x, y, width, height } = name;
    const top = y - 14;
    const right = x + width;
    const middle = x + width / 2;
    ctx.beginPath();
    ctx.moveTo(x - 26, y + height + 34);
    ctx.lineTo(x - 26, top);
    ctx.lineTo(x + 40, top - 34);
    ctx.lineTo(x + 130, top);
    ctx.lineTo(middle - 190, top);
    ctx.lineTo(middle - 110, top - 30);
    ctx.lineTo(middle - 60, top - 4);
    ctx.lineTo(middle, top - 56);
    ctx.lineTo(middle + 60, top - 4);
    ctx.lineTo(middle + 110, top - 30);
    ctx.lineTo(middle + 190, top);
    ctx.lineTo(right - 130, top);
    ctx.lineTo(right - 40, top - 34);
    ctx.lineTo(right + 26, top);
    ctx.lineTo(right + 26, y + height + 34);
    ctx.lineTo(right - 30, y + height + 12);
    ctx.lineTo(x + 30, y + height + 12);
    ctx.closePath();
    const metal = ctx.createLinearGradient(x, top - 56, x, y + height + 34);
    metal.addColorStop(0, "#ffffff");
    metal.addColorStop(0.35, palette.light);
    metal.addColorStop(1, palette.dark);
    ctx.fillStyle = metal;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // En-tête : le coût à droite, le nom dans la place qui reste.
  panel(name, 30, tone("paper"));
  checkContrast(name);
  const cost = parseManaCost(readCost(scene.cost) ?? "") ?? [];
  const symbolSize = Math.min(76, 620 / Math.max(1, cost.length) - 6);
  const costWidth = cost.length * (symbolSize + 6);
  for (const [index, { code }] of cost.entries()) {
    const x = name.x + name.width - 28 - costWidth + index * (symbolSize + 6) + 6;
    const y = name.y + (name.height - symbolSize) / 2;
    ctx.fillStyle = "rgb(0 0 0 / 55%)";
    ctx.beginPath();
    ctx.arc(x + symbolSize / 2 - 2, y + symbolSize / 2 + 4, symbolSize / 2, 0, 7);
    ctx.fill();
    symbol(`{${code}}`, x, y, symbolSize);
  }
  const nameFits = line(
    scene.name,
    { ...name, x: name.x + 34, width: name.width - 62 - (costWidth ? costWidth + 24 : 0) },
    { max: 80, min: 44 },
  );

  panel(type, 26, tone("paper"));
  checkContrast(type);
  const typeFits = line(
    scene.typeText || labels.type,
    { ...type, x: type.x + 34, width: type.width - 68 },
    { max: 66, min: 40 },
  );

  // Règles, filet, puis texte d'ambiance : un seul corps pour tous.
  const rules = readCardText(scene.rules, { loyalty: hasLoyalty(scene) });
  const flavor = readCardText(scene.flavor, { italic: true });
  let textFits = true;
  if (!isFull || rules.length + flavor.length > 0) panel(text, 10, tone("paper"));
  if (rules.length + flavor.length > 0) {
    checkContrast(text);
    const width = text.width - 80;
    const isUnderStats = scene.stats !== "" && stats.y < text.y + text.height;
    const room = text.height - (isUnderStats ? 116 : 76);
    const gap = rules.length > 0 && flavor.length > 0 ? 46 : 0;
    const fitted = fitText(
      (size) => {
        const top = layoutText(rules, size, width, measure);
        const bottom = layoutText(flavor, size, width, measure);
        return {
          top,
          bottom,
          height: top.height + gap + bottom.height,
          overflows: top.overflows || bottom.overflows,
        };
      },
      room,
      { max: 74, min: 46, step: 2 },
    );
    textFits = fitted.fits;
    const { size, top, bottom } = fitted;
    const start = text.y + 38 + Math.max(0, (room - fitted.height) / 2);
    const lines = (placed: TextLine[], from: number) => {
      for (const { pieces, y } of placed)
        for (const piece of pieces) {
          const x = text.x + 40 + piece.x;
          const baseline = from + y + size * 0.82;
          if (piece.loyalty) {
            shield(piece.text, x, baseline, size);
            continue;
          }
          if (piece.symbol && assets.get(piece.text.toUpperCase())) {
            symbol(piece.text, x + size * 0.03, baseline - size * 0.69, size * 0.8);
            continue;
          }
          font(size, { italic: piece.italic });
          ctx.fillStyle = ink;
          ctx.fillText(piece.text, x, baseline);
        }
    };
    lines(top.lines, start);
    if (gap) {
      ctx.fillStyle = isFull ? "rgb(255 255 255 / 45%)" : "rgb(0 0 0 / 35%)";
      ctx.fillRect(text.x + text.width * 0.16, start + top.height + gap / 2, text.width * 0.68, 3);
    }
    lines(bottom.lines, start + top.height + gap);
  }

  let statsFit = true;
  if (scene.stats) {
    // Posée sur le cadre de texte : opaque, sinon son bord se verrait au travers.
    panel(stats, 26, tone("paper"), 1);
    statsFit = line(
      scene.stats,
      { ...stats, x: stats.x + 16, width: stats.width - 32 },
      { max: 88, min: 44 },
      "center",
    );
  }

  const place = (layer: Layer) => {
    ctx.save();
    ctx.globalAlpha = layer.opacity / 100;
    ctx.translate(layer.x, layer.y);
    ctx.rotate((layer.angle * Math.PI) / 180);
    if (layer.kind === "image") {
      const image = assets.get(layer.image);
      if (image) {
        const height = (layer.size * image.naturalHeight) / image.naturalWidth;
        if (layer.shape !== "whole") {
          ctx.beginPath();
          const side = Math.min(layer.size, height);
          if (layer.shape === "circle") ctx.arc(0, 0, side / 2, 0, 7);
          else ctx.roundRect(-layer.size / 2, -height / 2, layer.size, height, side * 0.12);
          ctx.clip();
        }
        if (layer.isFlipped) ctx.scale(-1, 1);
        ctx.drawImage(image, -layer.size / 2, -height / 2, layer.size, height);
      }
    } else {
      const rows = printedText(layer.text).split("\n");
      font(layer.size, { weight: 700 });
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(4, layer.size * 0.09);
      // Le contour prend le ton opposé : le texte se lit sur toute illustration.
      ctx.strokeStyle = luminance(...hexToRgb(layer.color)) > 0.35 ? "#0b090d" : "#ffffff";
      ctx.fillStyle = layer.color;
      for (const [index, row] of rows.entries()) {
        const y = (index - (rows.length - 1) / 2) * layer.size * 1.1;
        if (layer.hasOutline) ctx.strokeText(row, 0, y);
        ctx.fillText(row, 0, y);
      }
    }
    ctx.restore();
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
  ctx.clip();
  for (const layer of scene.layers) if (!layer.isHidden) place(layer);
  ctx.restore();

  // La mention reste au-dessus de tout ce que la personne pose.
  ctx.fillStyle = "#d8d2cc";
  font(40);
  ctx.fillText(scene.artist ? `${labels.credit} ${scene.artist}` : "", credits.x, credits.y + 36);
  ctx.textAlign = "right";
  ctx.fillText(labels.notice, credits.x + credits.width, credits.y + 36);
  ctx.textAlign = "left";

  return {
    isReadable,
    fits: { name: nameFits, type: typeFits, text: textFits, stats: statsFit },
    unknown: [...assets].flatMap(([code, image]) => (image ? [] : [code])),
  };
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
  paintScene(canvas, scene, bitmap, assets, labels);
  bitmap?.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Rendu impossible")))),
  );
}
