import {
  type Box,
  hasText,
  isWalker,
  landColors,
  SCENE_SIZE,
  type Scene,
  type SceneColor,
  sceneBoxes,
  sceneColor,
  splitColors,
} from "../domain/scene.ts";
import { MATERIALS, type Material, materialOf, mixed, tileOf } from "./card-material.ts";

/** Ce qui se pose sous l'illustration, et ce qui se pose par-dessus. Les textes viennent après. */
export type Frame = { under: HTMLCanvasElement; over: HTMLCanvasElement; material: Material };

type Colors = {
  /** La matière du cadre et des bandeaux. */
  main: Material;
  /** Deux couleurs se partagent le filet et le papier, de gauche à droite. */
  halves: [Material, Material] | null;
};
function colorsOf(scene: Scene): Colors {
  const color = sceneColor(scene);
  if (color !== "custom") {
    const land = landColors(scene);
    if (land) {
      // Le cadre reste de pierre ; le filet et le papier prennent les couleurs produites, plus soutenues.
      const half = (each: SceneColor): Material => {
        const { paper, line } = MATERIALS[each];
        return { ...MATERIALS[each], paper: mixed(paper, line, 0.26) };
      };
      return { main: MATERIALS.land, halves: [half(land[0]), half(land[1])] };
    }
    const split = splitColors(scene);
    return {
      main: MATERIALS[color],
      halves: split && [MATERIALS[split[0]], MATERIALS[split[1]]],
    };
  }
  const { tint, secondTint } = scene;
  if (!secondTint) return { main: materialOf(tint), halves: null };
  return {
    main: materialOf(mixed(tint, secondTint, 0.5)),
    halves: [materialOf(tint), materialOf(secondTint)],
  };
}

/** Le corps de la carte : les bords communs à l'illustration et au texte. */
const SCENE_BODY = { x: 112, width: 1276 } as const;
/** De combien les côtés d'un bandeau se bombent. */
const BULGE = 21;
/** La largeur du filet de couleur. */
const LINE = 11;
const EDGE = "#15110e";

/** Un bandeau aux bouts bombés. `grow` l'élargit de tous les côtés. */
function bar({ x, y, width, height }: Box, grow = 0): Path2D {
  const path = new Path2D();
  const left = x - grow;
  const right = x + width + grow;
  const top = y - grow;
  const bottom = y + height + grow;
  const half = (bottom - top) / 2;
  const radius = (half * half + BULGE * BULGE) / (2 * BULGE);
  const angle = Math.asin(half / radius);
  path.moveTo(left + BULGE, top);
  path.lineTo(right - BULGE, top);
  path.arc(right - radius, top + half, radius, -angle, angle);
  path.lineTo(left + BULGE, bottom);
  path.arc(left + radius, top + half, radius, Math.PI - angle, Math.PI + angle);
  path.closePath();
  return path;
}
const rectangle = ({ x, y, width, height }: Box, grow = 0): Path2D => {
  const path = new Path2D();
  path.rect(x - grow, y - grow, width + 2 * grow, height + 2 * grow);
  return path;
};

/** La couronne d'une carte légendaire : deux ailes qui tiennent le nom, une pointe au centre. */
function crown({ x, y, width, height }: Box): Path2D {
  const path = new Path2D();
  const right = x + width;
  const middle = x + width / 2;
  const top = y - 22;
  path.moveTo(x - 32, y + height + 46);
  path.quadraticCurveTo(x - 44, y + 40, x - 34, top - 8);
  path.quadraticCurveTo(x + 10, top + 4, x + 34, top - 40);
  path.quadraticCurveTo(x + 70, top - 4, x + 190, top - 8);
  path.lineTo(middle - 250, top - 8);
  path.quadraticCurveTo(middle - 120, top - 8, middle - 92, top - 34);
  path.quadraticCurveTo(middle - 60, top - 10, middle, top - 46);
  path.quadraticCurveTo(middle + 60, top - 10, middle + 92, top - 34);
  path.quadraticCurveTo(middle + 120, top - 8, middle + 250, top - 8);
  path.lineTo(right - 190, top - 8);
  path.quadraticCurveTo(right - 70, top - 4, right - 34, top - 40);
  path.quadraticCurveTo(right - 10, top + 4, right + 34, top - 8);
  path.quadraticCurveTo(right + 44, y + 40, right + 32, y + height + 46);
  path.quadraticCurveTo(right + 4, y + height + 30, right - 8, y + height + 12);
  path.lineTo(x + 8, y + height + 12);
  path.quadraticCurveTo(x - 4, y + height + 30, x - 32, y + height + 46);
  path.closePath();
  return path;
}

/** Le fond noir des écussons de loyauté. */
export const WELL = "#15110f";
/** L'argent de leur bord, clair en haut. */
export function metal(ctx: CanvasRenderingContext2D, path: Path2D, { y, height }: Box) {
  const shine = ctx.createLinearGradient(0, y, 0, y + height);
  shine.addColorStop(0, "#f4f2f1");
  shine.addColorStop(0.5, "#b4afae");
  shine.addColorStop(1, "#7b7675");
  ctx.fillStyle = shine;
  ctx.fill(path);
}

/** L'écusson de la loyauté de départ : deux pointes en haut, une en bas. */
function loyaltyShield({ x, y, width, height }: Box): Path2D {
  const at = (u: number, v: number) => [x + u * width, y + v * height] as const;
  const path = new Path2D();
  path.moveTo(...at(0, 0.2));
  path.lineTo(...at(0.13, 0));
  path.quadraticCurveTo(...at(0.24, 0.16), ...at(0.36, 0.17));
  path.lineTo(...at(0.64, 0.17));
  path.quadraticCurveTo(...at(0.76, 0.16), ...at(0.87, 0));
  path.lineTo(...at(1, 0.2));
  path.quadraticCurveTo(...at(0.9, 0.48), ...at(0.95, 0.72));
  path.quadraticCurveTo(...at(0.68, 0.78), ...at(0.5, 1));
  path.quadraticCurveTo(...at(0.32, 0.78), ...at(0.05, 0.72));
  path.quadraticCurveTo(...at(0.1, 0.48), ...at(0, 0.2));
  path.closePath();
  return path;
}

/** L'écusson d'un coût : sa pointe monte pour « + », descend pour « − ». */
export function costShield({ x, y, width, height }: Box, cost: string): Path2D {
  const tip = height * 0.26;
  const up = cost.startsWith("+") ? tip : 0;
  const down = cost.startsWith("−") ? tip : 0;
  const right = x + width;
  const middle = x + width / 2;
  const path = new Path2D();
  path.moveTo(x, y + up * 0.8);
  path.quadraticCurveTo(middle - width * 0.2, y + up * 0.7, middle, y);
  path.quadraticCurveTo(middle + width * 0.2, y + up * 0.7, right, y + up * 0.8);
  path.quadraticCurveTo(right - width * 0.07, y + height / 2, right, y + height - down * 0.8);
  path.quadraticCurveTo(middle + width * 0.2, y + height - down * 0.7, middle, y + height);
  path.quadraticCurveTo(middle - width * 0.2, y + height - down * 0.7, x, y + height - down * 0.8);
  path.quadraticCurveTo(x + width * 0.07, y + height / 2, x, y + up * 0.8);
  path.closePath();
  return path;
}

function sheet(width: number): [HTMLCanvasElement, CanvasRenderingContext2D, number] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round((width * SCENE_SIZE.height) / SCENE_SIZE.width);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Dessin impossible");
  const scale = width / SCENE_SIZE.width;
  context.scale(scale, scale);
  context.imageSmoothingQuality = "high";
  return [canvas, context, scale];
}

function draw(scene: Scene, width: number): Frame {
  const boxes = sceneBoxes(scene);
  const isFull = scene.layout === "fullArt";
  const { main, halves } = colorsOf(scene);
  const [under, below, scale] = sheet(width);
  const [over, above] = sheet(width);

  /** La matière, répétée. Un carreau vaut un peu plus que sa taille : le grain reste fin à l'impression. */
  const textured = (ctx: CanvasRenderingContext2D, material: Material) => {
    const pattern = ctx.createPattern(tileOf(material), "repeat");
    pattern?.setTransform(new DOMMatrix().scale(1.15));
    return pattern ?? material.base;
  };
  /** Un ton qui passe d'une couleur à l'autre au milieu de la carte. */
  const tone = (ctx: CanvasRenderingContext2D, key: "line" | "paper" | "bar") => {
    if (!halves) return main[key];
    const fill = ctx.createLinearGradient(0, 0, SCENE_SIZE.width, 0);
    fill.addColorStop(0.4, halves[0][key]);
    fill.addColorStop(0.6, halves[1][key]);
    return fill;
  };
  const isCustomPair = halves !== null && scene.color === "custom";
  /** Le fond de matière d'une forme, ses deux moitiés fondues si la personne a choisi deux couleurs. */
  const lay = (ctx: CanvasRenderingContext2D, path: Path2D) => {
    ctx.fillStyle = textured(ctx, isCustomPair ? halves[0] : main);
    ctx.fill(path);
    if (!isCustomPair) return;
    const [half, context] = sheet(width);
    context.fillStyle = textured(context, halves[1]);
    context.fill(path);
    context.globalCompositeOperation = "destination-in";
    const fade = context.createLinearGradient(0, 0, SCENE_SIZE.width, 0);
    fade.addColorStop(0.35, "transparent");
    fade.addColorStop(0.65, "#000000");
    context.fillStyle = fade;
    context.fillRect(0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
    ctx.drawImage(half, 0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
  };
  /** Une lumière ou une ombre à l'intérieur d'une forme, le long du bord opposé à `x` et `y`. */
  const inner = (
    ctx: CanvasRenderingContext2D,
    path: Path2D,
    { x, y, blur, color }: { x: number; y: number; blur: number; color: string },
  ) => {
    ctx.save();
    ctx.clip(path);
    ctx.shadowColor = color;
    ctx.shadowBlur = blur * scale;
    ctx.shadowOffsetX = x * scale;
    ctx.shadowOffsetY = y * scale;
    const around = new Path2D();
    around.rect(-400, -400, SCENE_SIZE.width + 800, SCENE_SIZE.height + 800);
    around.addPath(path);
    ctx.fillStyle = "#000000";
    ctx.fill(around, "evenodd");
    ctx.restore();
  };
  const shadowed = (ctx: CanvasRenderingContext2D, blur: number, y: number, paint: () => void) => {
    ctx.save();
    ctx.shadowColor = "rgb(0 0 0 / 75%)";
    ctx.shadowBlur = blur * scale;
    ctx.shadowOffsetY = y * scale;
    paint();
    ctx.restore();
  };
  const outline = (ctx: CanvasRenderingContext2D, path: Path2D, size: number, color = EDGE) => {
    ctx.lineWidth = size;
    ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.stroke(path);
  };

  const { frame, name, art, type, text, stats } = boxes;
  below.fillStyle = "#16120f";
  below.fillRect(0, 0, SCENE_SIZE.width, SCENE_SIZE.height);

  const walker = isWalker(scene);
  /** Le filet : une seule forme, qui suit les bandeaux et descend autour du texte. */
  const bottom = Math.max(text.y + text.height, art.y + art.height);
  const line = new Path2D();
  line.addPath(bar(name, LINE));
  if (type.y < bottom) line.addPath(bar(type, LINE));
  line.addPath(
    rectangle({
      x: SCENE_BODY.x - LINE,
      y: name.y + name.height / 2,
      width: SCENE_BODY.width + 2 * LINE,
      height: (walker ? type.y : bottom) - name.y - name.height / 2 + LINE + 1,
    }),
  );
  if (walker) line.addPath(rectangle(text, LINE));
  if (type.y >= bottom) line.addPath(bar(type, LINE));

  if (!isFull) {
    const plate = new Path2D();
    plate.roundRect(frame.x, frame.y, frame.width, frame.height, [24, 24, 110, 110]);
    lay(below, plate);
    inner(below, plate, { x: 3, y: 5, blur: 5, color: "rgb(255 255 255 / 55%)" });
    inner(below, plate, { x: -5, y: -6, blur: 12, color: "rgb(0 0 0 / 50%)" });
    shadowed(below, 22, 6, () => {
      below.fillStyle = tone(below, "line");
      below.fill(line);
    });
    below.fillStyle = tone(below, "line");
    below.fill(line);
    below.fillStyle = "#0b0908";
    below.fill(rectangle(art, 1));
  }

  // La couronne passe derrière le bandeau du nom.
  if (scene.hasCrown) {
    const shape = crown(name);
    shadowed(above, 18, 5, () => lay(above, shape));
    inner(above, shape, { x: 4, y: 7, blur: 5, color: "rgb(255 255 255 / 80%)" });
    inner(above, shape, { x: -5, y: -7, blur: 9, color: "rgb(0 0 0 / 60%)" });
    outline(above, shape, 5);
    const gap = bar(name, LINE);
    above.fillStyle = tone(above, "line");
    above.fill(gap);
  }

  // La matière ne fait que teinter le papier, sauf si la personne baisse le voile.
  const veil = isFull ? scene.veil / 100 : 1 - (1 - scene.veil / 100) ** 1.35;
  /** Un fond de texte : la matière du cadre, voilée de clair ; sur une grande illustration, de sombre. */
  const surface = (path: Path2D, fill: string | CanvasGradient) => {
    if (!isFull) lay(above, path);
    above.save();
    above.globalAlpha = veil;
    above.fillStyle = isFull ? mixed(main.low, "#0c090c", 0.72) : fill;
    above.fill(path);
    above.restore();
    if (isFull) return;
    // Le papier garde le grain du cadre, en demi-teinte.
    above.save();
    above.globalCompositeOperation = "soft-light";
    above.globalAlpha = 0.42;
    lay(above, path);
    above.restore();
  };
  const strip = (box: Box) => {
    const shape = bar(box);
    if (isFull) {
      outline(above, shape, 2 * LINE - 2, EDGE);
      above.save();
      above.globalCompositeOperation = "destination-out";
      above.fill(shape);
      above.restore();
      above.save();
      above.lineWidth = 9;
      above.strokeStyle = tone(above, "line");
      above.stroke(bar(box, 4));
      above.restore();
    }
    surface(shape, isCustomPair ? tone(above, "bar") : main.bar);
    const glow = isFull ? "rgb(255 255 255 / 45%)" : "rgb(255 255 255 / 95%)";
    inner(above, shape, { x: 3, y: 8, blur: 4, color: glow });
    inner(above, shape, { x: 7, y: -2, blur: 9, color: "rgb(30 24 22 / 45%)" });
    inner(above, shape, { x: -5, y: -10, blur: 8, color: "rgb(30 24 22 / 72%)" });
    outline(above, shape, 4);
  };
  strip(name);
  strip(type);

  if (text.height > 0 && (!isFull || hasText(scene))) {
    const shape = rectangle(text);
    if (isFull) {
      above.lineWidth = 2 * LINE;
      above.strokeStyle = tone(above, "line");
      above.save();
      const outside = rectangle({ x: 0, y: 0, ...SCENE_SIZE });
      outside.addPath(shape);
      above.clip(outside, "evenodd");
      above.stroke(shape);
      above.restore();
    }
    surface(shape, tone(above, "paper"));
    inner(above, shape, { x: 5, y: -6, blur: 5, color: "rgb(255 255 255 / 70%)" });
    inner(above, shape, { x: -5, y: 9, blur: 10, color: "rgb(30 24 22 / 60%)" });
  }

  if (scene.stats && walker) {
    const shape = loyaltyShield(stats);
    shadowed(above, 18, 6, () => metal(above, shape, stats));
    inner(above, shape, { x: 3, y: 5, blur: 4, color: "rgb(255 255 255 / 75%)" });
    outline(above, shape, 3);
    const well = loyaltyShield({
      x: stats.x + 13,
      y: stats.y + 13,
      width: stats.width - 26,
      height: stats.height - 27,
    });
    above.fillStyle = WELL;
    above.fill(well);
  } else if (scene.stats) {
    const shape = bar(stats);
    shadowed(above, 20, 5, () => {
      lay(above, shape);
    });
    above.fillStyle = mixed(main.bar, "#ffffff", 0.25);
    above.globalAlpha = 0.86;
    above.fill(shape);
    above.globalAlpha = 1;
    inner(above, shape, { x: 4, y: 6, blur: 5, color: "rgb(255 255 255 / 95%)" });
    inner(above, shape, { x: -5, y: -7, blur: 7, color: "rgb(30 24 22 / 60%)" });
    outline(above, shape, 4);
    const well = bar({
      x: stats.x + 17,
      y: stats.y + 17,
      width: stats.width - 34,
      height: stats.height - 34,
    });
    above.fillStyle = isFull ? mixed(main.low, "#0c090c", 0.72) : main.bar;
    above.fill(well);
    inner(above, well, { x: 6, y: 9, blur: 8, color: "rgb(20 16 14 / 72%)" });
    if (!isFull) inner(above, well, { x: -3, y: -5, blur: 4, color: "rgb(255 255 255 / 90%)" });
  }
  return { under, over, material: main };
}

const kept = new Map<string, Frame>();
/** Le cadre ne dépend d'aucun texte : il se redessine seulement quand la présentation change. */
export function frameOf(scene: Scene, width: number): Frame {
  const key = JSON.stringify([
    width,
    scene.layout,
    sceneColor(scene),
    splitColors(scene),
    landColors(scene),
    scene.color === "custom" && [scene.tint, scene.secondTint],
    scene.hasCrown,
    scene.veil,
    scene.stats !== "",
    hasText(scene),
    isWalker(scene),
  ]);
  const known = kept.get(key);
  if (known) return known;
  const made = draw(scene, width);
  // L'aperçu du recto et celui du verso : au-delà, la mémoire d'un téléphone compte davantage.
  if (width < SCENE_SIZE.width) {
    for (const old of [...kept.keys()].slice(0, -1)) kept.delete(old);
    kept.set(key, made);
  }
  return made;
}
