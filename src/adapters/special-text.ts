import { type Box, SCENE_SIZE } from "../domain/scene.ts";

const GOLD = ["#f1e3ae", "#c9a95a", "#8d6b2a"] as const;
const DARK = "#191614";
const HEXAGON = { width: 116, height: 134 } as const;

function gilded(ctx: CanvasRenderingContext2D, top: number, bottom: number) {
  const fill = ctx.createLinearGradient(0, top, 0, bottom);
  for (const [index, stop] of GOLD.entries()) fill.addColorStop(index / 2, stop);
  return fill;
}

/** La place d'un chapitre : ses hexagones se suivent de haut en bas. */
export const chapterHeight = (count: number) => count * (HEXAGON.height + 6);

/** Le ruban d'une saga, du premier chapitre à sa pointe, sous les hexagones. */
export function ribbon(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  bottom: number,
  color?: string,
) {
  const right = left + 90;
  const shape = new Path2D();
  shape.moveTo(left, top - 170);
  shape.quadraticCurveTo(left + 14, top - 50, right, top);
  shape.lineTo(right, bottom);
  shape.lineTo(left + 45, bottom + 76);
  shape.lineTo(left, bottom);
  shape.closePath();
  ctx.save();
  ctx.shadowColor = "rgb(0 0 0 / 55%)";
  ctx.shadowBlur = (10 * ctx.canvas.width) / SCENE_SIZE.width;
  const fill = ctx.createLinearGradient(left, 0, right, 0);
  const edge = color ?? "#3b3632";
  fill.addColorStop(0, edge);
  fill.addColorStop(0.5, color ?? DARK);
  fill.addColorStop(1, edge);
  ctx.fillStyle = fill;
  ctx.fill(shape);
  ctx.restore();
  ctx.lineWidth = 7;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#b8974c";
  ctx.stroke(shape);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgb(255 240 190 / 55%)";
  ctx.stroke(shape);
}

/** Un trait gravé dans le papier, au-dessus d'un chapitre. */
export function groove(ctx: CanvasRenderingContext2D, left: number, right: number, y: number) {
  ctx.fillStyle = "rgb(40 32 30 / 30%)";
  ctx.fillRect(left, y, right - left, 3);
  ctx.fillStyle = "rgb(255 255 255 / 85%)";
  ctx.fillRect(left, y + 3, right - left, 3);
}

/** La barre d'un niveau de classe : claire, sous un trait qui pointe vers elle en son milieu. */
export function levelBar(
  ctx: CanvasRenderingContext2D,
  { x, y, width, height }: Box,
  colors: { fill: string; edge: string },
) {
  const middle = x + width / 2;
  const bar = new Path2D();
  bar.moveTo(x, y);
  bar.lineTo(middle - 26, y);
  bar.lineTo(middle, y + 24);
  bar.lineTo(middle + 26, y);
  bar.lineTo(x + width, y);
  bar.lineTo(x + width, y + height);
  bar.lineTo(x, y + height);
  bar.closePath();
  ctx.save();
  ctx.shadowColor = "rgb(20 14 12 / 55%)";
  ctx.shadowBlur = (12 * ctx.canvas.width) / SCENE_SIZE.width;
  ctx.fillStyle = colors.fill;
  ctx.fill(bar);
  ctx.restore();
  ctx.save();
  ctx.clip(bar);
  const shade = ctx.createLinearGradient(0, y, 0, y + height);
  shade.addColorStop(0, "rgb(255 255 255 / 45%)");
  shade.addColorStop(0.5, "rgb(255 255 255 / 0%)");
  shade.addColorStop(1, "rgb(30 24 22 / 24%)");
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, width, height);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(middle - 26, y);
  ctx.lineTo(middle, y + 24);
  ctx.lineTo(middle + 26, y);
  ctx.lineTo(x + width, y);
  ctx.lineWidth = 5;
  ctx.lineJoin = "miter";
  ctx.strokeStyle = colors.edge;
  ctx.stroke();
}

/** Le numéro d'un chapitre, dans son hexagone doré. */
export function chapterMark(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
) {
  const hexagon = (less: number) => {
    const [w, h] = [HEXAGON.width / 2 - less, HEXAGON.height / 2 - less * 1.1];
    const path = new Path2D();
    path.moveTo(x, y - h);
    path.lineTo(x + w, y - h * 0.52);
    path.lineTo(x + w, y + h * 0.52);
    path.lineTo(x, y + h);
    path.lineTo(x - w, y + h * 0.52);
    path.lineTo(x - w, y - h * 0.52);
    path.closePath();
    return path;
  };
  ctx.save();
  ctx.shadowColor = "rgb(0 0 0 / 70%)";
  ctx.shadowBlur = (10 * ctx.canvas.width) / SCENE_SIZE.width;
  ctx.fillStyle = gilded(ctx, y - 67, y + 67);
  ctx.fill(hexagon(0));
  ctx.restore();
  const face = ctx.createLinearGradient(0, y - 60, 0, y + 60);
  face.addColorStop(0, "#f3ebd0");
  face.addColorStop(1, "#d3bf8a");
  ctx.fillStyle = face;
  ctx.fill(hexagon(9));
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgb(70 50 15 / 75%)";
  ctx.stroke(hexagon(9));
  ctx.stroke(hexagon(0));
  ctx.font = font;
  ctx.fillStyle = DARK;
  ctx.textAlign = "center";
  ctx.fillText(text, x, y + 23);
  // Les chiffres romains portent une barre en haut et en bas.
  const half = ctx.measureText(text).width / 2 + 3;
  ctx.fillRect(x - half, y - 27, 2 * half, 5);
  ctx.fillRect(x - half, y + 21, 2 * half, 5);
  ctx.textAlign = "left";
}

/** Un symbole de mana sans son rond, teint et légèrement en relief, au milieu de cette boîte. */
export function bareSymbol(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | HTMLCanvasElement,
  { x, y, width, height }: Box,
  color: string,
  hasShadow: boolean,
) {
  const scale = ctx.canvas.width / SCENE_SIZE.width;
  const size = Math.min(width, height);
  const sheet = document.createElement("canvas");
  sheet.width = Math.max(1, Math.round(size * scale));
  sheet.height = sheet.width;
  const pen = sheet.getContext("2d");
  if (!pen) return;
  pen.drawImage(image, 0, 0, sheet.width, sheet.height);
  const pixels = pen.getImageData(0, 0, sheet.width, sheet.height);
  const { data } = pixels;
  for (let index = 0; index < data.length; index += 4) {
    const light = Math.max(data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0);
    // Le dessin est noir sur un rond clair : plus c'est sombre, plus on le garde.
    data[index + 3] = (data[index + 3] ?? 0) * Math.min(1, Math.max(0, (160 - light) / 130));
  }
  pen.putImageData(pixels, 0, 0);
  pen.globalCompositeOperation = "source-in";
  pen.fillStyle = color;
  pen.fillRect(0, 0, sheet.width, sheet.height);
  ctx.save();
  const place = [x + (width - size) / 2, y + (height - size) / 2, size, size] as const;
  if (hasShadow) {
    for (const [shadow, shift] of [
      ["rgb(255 255 255 / 80%)", -4],
      ["rgb(30 20 15 / 70%)", 5],
    ] as const) {
      ctx.shadowColor = shadow;
      ctx.shadowBlur = 7 * scale;
      ctx.shadowOffsetX = -shift * scale;
      ctx.shadowOffsetY = shift * scale;
      ctx.drawImage(sheet, ...place);
    }
    ctx.shadowColor = "transparent";
  }
  ctx.drawImage(sheet, ...place);
  ctx.restore();
}

/** Les deux pages d'une aventure : la pliure, puis les deux bandeaux du sort sur celle de gauche. */
export function openBook(
  ctx: CanvasRenderingContext2D,
  text: Box,
  fold: number,
  bars: { name: string; type: string },
) {
  const { x, y, height } = text;
  const end = y + height;
  const shade = (from: number, to: number, strength: number) => {
    const fill = ctx.createLinearGradient(from, 0, to, 0);
    fill.addColorStop(0, `rgb(40 26 20 / ${strength}%)`);
    fill.addColorStop(1, "rgb(40 26 20 / 0%)");
    ctx.fillStyle = fill;
    ctx.fillRect(Math.min(from, to), y, Math.abs(to - from), height);
  };
  shade(fold, fold - 120, 30);
  shade(fold, fold + 90, 42);
  shade(x + text.width, x + text.width - 60, 22);
  /** Un bandeau dont le bord du haut ondule, comme une page. */
  const strip = (top: number, bottom: number, color: string) => {
    const shape = new Path2D();
    shape.moveTo(x, top);
    shape.lineTo(fold - 110, top);
    shape.quadraticCurveTo(fold - 20, top, fold, top + 24);
    shape.lineTo(fold, bottom + 24);
    shape.quadraticCurveTo(fold - 20, bottom, fold - 110, bottom);
    shape.lineTo(x, bottom);
    shape.closePath();
    ctx.fillStyle = color;
    ctx.fill(shape);
    const light = ctx.createLinearGradient(0, top, 0, bottom);
    light.addColorStop(0, "rgb(255 255 255 / 22%)");
    light.addColorStop(0.2, "rgb(255 255 255 / 0%)");
    light.addColorStop(1, "rgb(0 0 0 / 18%)");
    ctx.fillStyle = light;
    ctx.fill(shape);
    const fade = ctx.createLinearGradient(fold - 110, 0, fold, 0);
    fade.addColorStop(0, "rgb(0 0 0 / 0%)");
    fade.addColorStop(1, "rgb(0 0 0 / 38%)");
    ctx.fillStyle = fade;
    ctx.fill(shape);
  };
  strip(y + 2, y + 92, bars.name);
  strip(y + 92, y + 188, bars.type);
  ctx.fillStyle = "rgb(30 20 16 / 70%)";
  ctx.fillRect(fold - 2, y + 12, 4, end - y - 12);
}
