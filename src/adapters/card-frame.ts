import { isPresent, type Part, partEra, partStyle, STAMP_BOX } from "../domain/parts.ts";
import {
  type Box,
  basicSymbol,
  hasDarkFrame,
  hasText,
  isDarkPart,
  isDarkSide,
  isExtended,
  isOldEra,
  isOverArt,
  isSideways,
  isWalker,
  landColors,
  levelBands,
  markSpot,
  SCENE_SIZE,
  type Scene,
  type SceneColor,
  sagaChapters,
  sagaPanels,
  sceneBoxes,
  sceneColor,
  secondNameBox,
  sheetSize,
  splitColors,
  uprightBox,
} from "../domain/scene.ts";
import {
  exactMaterial,
  MATERIALS,
  type Material,
  materialOf,
  mixed,
  oldMaterial,
  tileOf,
} from "./card-material.ts";
import { MARK_RADIUS, markShape } from "./side-mark.ts";

/** Les bandeaux d'un verso, mesurés sur de vraies cartes. */
const BACK_BARS: Record<SceneColor, string> = {
  white: "#a0978c",
  blue: "#45709b",
  black: "#4b484c",
  red: "#8c4128",
  green: "#3a6d55",
  gold: "#a58a4b",
  artifact: "#7b858e",
  land: "#8f867a",
};

/** Les éléments de matière. Les textes et l'illustration se dessinent à part. */
export const FRAME_PARTS = [
  "border",
  "frame",
  "line",
  "crown",
  "secondBar",
  "nameBar",
  "typeBar",
  "textBox",
  "statsBox",
  "stamp",
] as const satisfies readonly Part[];
export type FramePart = (typeof FRAME_PARTS)[number];

/** Le fond des terrains de base, bien plus teinté que celui des autres cartes. */
const BASIC_PAPER: Partial<Record<SceneColor, string>> = {
  white: "#f3e4c0",
  blue: "#b1c8e8",
  black: "#b3adb2",
  red: "#eda189",
  green: "#bbd5c5",
};

type Colors = {
  /** La matière du cadre et des bandeaux. */
  main: Material;
  /** Deux couleurs se partagent le filet et le papier, de gauche à droite. */
  halves: [Material, Material] | null;
};
/** Le papier d'une moitié de carte est plus teinté que celui d'une carte d'une seule couleur. */
const halfOf = (each: SceneColor): Material => {
  const { paper, line } = MATERIALS[each];
  return { ...MATERIALS[each], paper: mixed(paper, line, 0.14) };
};
function colorsOf(scene: Scene, part: FramePart): Colors {
  const own = partStyle(scene, part).color;
  if (own) return { main: exactMaterial(own), halves: null };
  const color = sceneColor(scene);
  const era = partEra(scene, part);
  const isOld = isOldEra(era);
  if (color !== "custom") {
    const land = landColors(scene);
    if (land) {
      const isBasic = basicSymbol(scene) !== null;
      // Le cadre reste de pierre ; le filet et le papier prennent les couleurs produites, plus soutenues.
      const half = (each: SceneColor): Material => {
        const { paper, line } = MATERIALS[each];
        return {
          ...MATERIALS[each],
          paper: (isBasic && BASIC_PAPER[each]) || mixed(paper, line, 0.26),
        };
      };
      return {
        main: isOld ? oldMaterial("land") : MATERIALS.land,
        halves: [half(land[0]), half(land[1])],
      };
    }
    if (isOld) return { main: oldMaterial(color), halves: null };
    // Avant 2015, deux couleurs donnaient un cadre tout doré.
    const split = era === "2015" ? splitColors(scene) : null;
    return {
      main: MATERIALS[color],
      halves: split && [halfOf(split[0]), halfOf(split[1])],
    };
  }
  const { tint, secondTint } = scene;
  if (!secondTint) return { main: materialOf(tint), halves: null };
  return {
    main: materialOf(mixed(tint, secondTint, 0.5)),
    halves: [materialOf(tint), materialOf(secondTint)],
  };
}

/** De combien les côtés d'un bandeau se bombent. */
const BULGE = 21;
/** La largeur du filet de couleur. */
const LINE = 11;
const EDGE = "#15110e";

/** Un bandeau aux bouts bombés. `grow` l'élargit de tous les côtés. */
export function bar({ x, y, width, height }: Box, grow = 0): Path2D {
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

/** L'indicateur de double face, s'il se voit : le bandeau du nom lui laisse sa place. */
const shownMark = (scene: Scene) =>
  isPresent(scene, "sideMark") && !partStyle(scene, "sideMark").isHidden ? scene.sideMark : null;
/** Le bandeau du nom, creusé autour de l'indicateur. */
function notched({ x, y, width, height }: Box, middle: { x: number; y: number }): Path2D {
  const path = new Path2D();
  const half = height / 2;
  const radius = (half * half + BULGE * BULGE) / (2 * BULGE);
  const angle = Math.asin(half / radius);
  const around = 78;
  const turn = Math.asin(half / around);
  if (middle.x > x + half * 2) {
    path.arc(x + radius, y + half, radius, Math.PI - angle, Math.PI + angle);
    path.arc(middle.x, middle.y, around, Math.PI + turn, Math.PI - turn, true);
  } else {
    path.arc(middle.x, middle.y, around, turn, -turn, true);
    path.arc(x + width - radius, y + half, radius, -angle, angle);
  }
  path.closePath();
  return path;
}

const isCrowned = (scene: Scene) =>
  isPresent(scene, "crown") && !partStyle(scene, "crown").isHidden;
/** Où la couronne rend la main au filet, de chaque côté de l'illustration. */
const CROWN_FOOT = 244;
/**
 * La couronne d'une carte légendaire : deux cornes de chaque côté, un dôme au centre, et des flancs
 * échancrés qui descendent jusqu'à `foot`. La moitié droite est le reflet de la gauche.
 */
function crown({ x, y, width }: Box, foot: number): Path2D {
  const half = new Path2D();
  const at = (u: number, v: number) => [x + u, y + v] as const;
  half.moveTo(...at(width / 2, 120));
  half.lineTo(...at(width / 2, -62));
  // Le dôme, son cran, puis les deux creux entre les cornes.
  half.bezierCurveTo(...at(width / 2 - 52, -62), ...at(width / 2 - 104, -51), ...at(527, -31));
  half.lineTo(...at(516, -46));
  half.bezierCurveTo(...at(440, -23), ...at(392, -9), ...at(346, -9));
  half.bezierCurveTo(...at(290, -9), ...at(234, -24), ...at(184, -50));
  half.quadraticCurveTo(...at(163, -35), ...at(149, -9));
  half.bezierCurveTo(...at(92, -10), ...at(40, -14), ...at(-5, -43));
  // Le flanc : un ventre, une pointe, puis le pied.
  half.bezierCurveTo(...at(-32, -15), ...at(-44, 12), ...at(-44, 28));
  half.bezierCurveTo(...at(-43, 44), ...at(-32, 52), ...at(-32, 63));
  half.bezierCurveTo(...at(-34, 72), ...at(-42, 74), ...at(-49, 81));
  half.bezierCurveTo(...at(-47, 108), ...at(-37, 128), ...at(-25, foot - y));
  half.quadraticCurveTo(...at(-20, foot - y - 17), ...at(8, foot - y - 17));
  half.lineTo(...at(24, foot - y - 17));
  half.closePath();
  const path = new Path2D();
  path.addPath(half);
  path.addPath(half, new DOMMatrix([-1, 0, 0, 1, 2 * x + width, 0]));
  return path;
}

/** Le pied de la couronne : le filet, plus large en haut, rejoint sa place le long de l'illustration. */
function crownFeet({ x, width }: Box): Path2D {
  const foot = new Path2D();
  foot.moveTo(x - 18, CROWN_FOOT - 30);
  foot.lineTo(x - 21, CROWN_FOOT + 44);
  foot.bezierCurveTo(x - 20, CROWN_FOOT + 76, x + 8, CROWN_FOOT + 84, x + 11, CROWN_FOOT + 128);
  foot.lineTo(x + 24, CROWN_FOOT + 128);
  foot.lineTo(x + 24, CROWN_FOOT - 30);
  foot.closePath();
  const path = new Path2D();
  path.addPath(foot);
  path.addPath(foot, new DOMMatrix([-1, 0, 0, 1, 2 * x + width, 0]));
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

/** L'étoile de la défense : quatre grandes pointes aux coins, et de plus petites entre elles. */
function burst({ x, y, width, height }: Box): Path2D {
  const path = new Path2D();
  const points = [
    [0.02, 0.02],
    [0.31, 0.12],
    [0.5, 0.03],
    [0.69, 0.12],
    [0.98, 0.02],
    [0.88, 0.31],
    [0.99, 0.5],
    [0.88, 0.69],
    [0.98, 0.98],
    [0.69, 0.88],
    [0.5, 0.99],
    [0.31, 0.88],
    [0.02, 0.98],
    [0.12, 0.69],
    [0.01, 0.5],
    [0.12, 0.31],
  ] as const;
  for (const [u, v] of points) path.lineTo(x + u * width, y + v * height);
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

function sheet(
  width: number,
  size: { width: number; height: number } = SCENE_SIZE,
): [HTMLCanvasElement, CanvasRenderingContext2D, number] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((width * size.width) / SCENE_SIZE.width);
  canvas.height = Math.round((width * size.height) / SCENE_SIZE.width);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Dessin impossible");
  const scale = width / SCENE_SIZE.width;
  context.scale(scale, scale);
  context.imageSmoothingQuality = "high";
  return [canvas, context, scale];
}

/** Ce que le bord entoure : la plaque du cadre, ou la grande illustration, à un cheveu près. */
function insideBorder(scene: Scene): Path2D {
  const path = new Path2D();
  const hole = ({ x, y, width, height }: Box, corners: number | number[]) =>
    path.roundRect(x + 3, y + 3, width - 6, height - 6, corners);
  const { art, frame } = sceneBoxes(scene);
  if (isSideways(scene)) hole(uprightBox(scene, art), 150);
  else if (isOverArt(scene))
    hole(
      art,
      scene.layout === "token" ? [24, 24, 110, 110] : scene.isBorderless ? [0, 0, 120, 120] : 24,
    );
  else if (partEra(scene, "frame") !== "2015")
    hole({ ...frame, height: Math.max(frame.height, 1932) }, 6);
  else if (isCrowned(scene)) {
    // La couronne se découpe sur le bord : il descend jusqu'à son pied.
    const y = CROWN_FOOT + 86;
    hole({ ...frame, y, height: frame.y + frame.height - y }, [0, 0, 110, 110]);
  } else hole(frame, [24, 24, 110, 110]);
  return path;
}

/** Un seul élément, sur une feuille transparente au format de la carte. */
function draw(part: FramePart, scene: Scene, width: number, logo: CanvasImageSource | null) {
  const boxes = sceneBoxes(scene);
  const isFull = isOverArt(scene);
  const isWide = isExtended(scene);
  const own = partStyle(scene, part).color;
  const isDark = isDarkPart(scene, part);
  const isInverted = hasDarkFrame(scene);
  const { main, halves } = colorsOf(scene, part);
  // `size` : la feuille de cet élément, couchée pour une bataille.
  const size = part === "border" || part === "stamp" ? SCENE_SIZE : sheetSize(scene);
  const [canvas, above, scale] = sheet(width, size);
  const below = above;

  /** La matière, répétée. Un carreau vaut un peu plus que sa taille : le grain reste fin à l'impression. */
  const textured = (ctx: CanvasRenderingContext2D, material: Material) => {
    const pattern = ctx.createPattern(tileOf(material), "repeat");
    pattern?.setTransform(new DOMMatrix().scale(0.8));
    return pattern ?? material.base;
  };
  /** Un ton qui passe d'une couleur à l'autre au milieu de la carte. */
  const tone = (ctx: CanvasRenderingContext2D, key: "line" | "paper" | "bar" | "crown") => {
    const of = (each: Material) => (key === "crown" ? (each.crown ?? each.line) : each[key]);
    if (!halves) return of(main);
    const fill = ctx.createLinearGradient(0, 0, size.width, 0);
    fill.addColorStop(0.4, of(halves[0]));
    fill.addColorStop(0.6, of(halves[1]));
    return fill;
  };
  const isCustomPair = halves !== null && scene.color === "custom";
  /** Le fond de matière d'une forme, ses deux moitiés fondues si la personne a choisi deux couleurs. */
  const lay = (ctx: CanvasRenderingContext2D, path: Path2D) => {
    ctx.fillStyle = textured(ctx, isCustomPair ? halves[0] : main);
    ctx.fill(path);
    if (!isCustomPair) return;
    const [half, context] = sheet(width, size);
    context.fillStyle = textured(context, halves[1]);
    context.fill(path);
    context.globalCompositeOperation = "destination-in";
    const fade = context.createLinearGradient(0, 0, size.width, 0);
    fade.addColorStop(0.35, "transparent");
    fade.addColorStop(0.65, "#000000");
    context.fillStyle = fade;
    context.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(half, 0, 0, size.width, size.height);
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
    around.rect(-400, -400, size.width + 800, size.height + 800);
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
  const mark = shownMark(scene);
  const spot = markSpot(scene);
  /** Le bandeau du nom et l'anneau de son indicateur. */
  const nameEdge = () => {
    const edge = bar(name, LINE);
    if (mark) edge.addPath(markShape(mark, spot, MARK_RADIUS + LINE + 3));
    return edge;
  };
  const isOld = isOldEra(partEra(scene, part));
  /** Un creux taillé dans la matière, éclairé d'en haut à droite. */
  const recess = ({ x, y, width, height }: Box, depth: number) => {
    const [right, bottom] = [x + width, y + height];
    const sides = [
      [[x, y], [right, y], [right + depth, y - depth], [x - depth, y - depth], "rgb(0 0 0 / 52%)"],
      [
        [right, y],
        [right, bottom],
        [right + depth, bottom + depth],
        [right + depth, y - depth],
        "rgb(0 0 0 / 40%)",
      ],
      [
        [x, bottom],
        [right, bottom],
        [right + depth, bottom + depth],
        [x - depth, bottom + depth],
        "rgb(255 214 196 / 52%)",
      ],
      [
        [x, y],
        [x, bottom],
        [x - depth, bottom + depth],
        [x - depth, y - depth],
        "rgb(255 214 196 / 38%)",
      ],
    ] as const;
    const around = rectangle({ x, y, width, height }, depth);
    lay(above, around);
    for (const [one, two, three, four, shade] of sides) {
      above.beginPath();
      above.moveTo(...one);
      for (const corner of [two, three, four]) above.lineTo(...corner);
      above.closePath();
      above.fillStyle = shade;
      above.fill();
    }
    outline(above, around, 3, "rgb(20 12 8 / 75%)");
    outline(above, rectangle({ x, y, width, height }), 3, "rgb(20 12 8 / 65%)");
  };
  if (part === "border") {
    below.fillStyle = own ?? "#16120f";
    below.fillRect(0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
    // Le bord n'est que le tour de la carte : son milieu reste transparent.
    below.globalCompositeOperation = "destination-out";
    below.fill(insideBorder(scene));
    below.globalCompositeOperation = "source-over";
  }

  // Le traitement Animus encadre l'image avec des panneaux anguleux.
  if (
    scene.set === "acr" &&
    scene.layout === "fullArt" &&
    scene.isBorderless &&
    (part === "nameBar" || part === "typeBar" || part === "textBox" || part === "statsBox")
  ) {
    const box =
      part === "nameBar" ? name : part === "typeBar" ? type : part === "textBox" ? text : stats;
    const { x, y, width: w, height: h } = box;
    const title = part === "nameBar",
      kind = part === "typeBar",
      power = part === "statsBox";
    above.save();
    above.globalAlpha = scene.veil / 100;
    above.fillStyle = own ?? (kind ? "#20334e" : power ? "#83591b" : "#f5f5f5");
    if (title || kind) above.fillRect(0, y, kind ? 1500 : 1445, h);
    else {
      const path = new Path2D();
      path.moveTo(x + (power ? 55 : 0), y);
      path.lineTo(x + w, y);
      path.lineTo(x + w, y + h);
      path.lineTo(x, y + h);
      if (!power) {
        path.lineTo(x - 72, y + h - 130);
        path.lineTo(x - 12, y + h * 0.48);
        path.lineTo(x - 70, y + 65);
      }
      path.closePath();
      above.fill(path);
      if (power) outline(above, path, 6, "#d7ad48");
    }
    if (title || kind) {
      above.translate(title ? 45 : 1470, y + h / 2);
      above.rotate(Math.PI / 4);
      above.fillStyle = "#b17a22";
      above.fillRect(-32, -32, 64, 64);
      above.strokeStyle = "#ffffff";
      above.lineWidth = 4;
      above.strokeRect(-32, -32, 64, 64);
    }
    above.restore();
    return canvas;
  }
  const walker = isWalker(scene);
  /** Le filet : une seule forme, qui suit les bandeaux et descend autour du texte. */
  const bottom = Math.max(text.y + text.height, art.y + art.height);
  const sides = isWide ? text : art;
  const left = Math.min(sides.x, text.x);
  const body = Math.max(sides.x + sides.width, text.x + text.width) - left;
  const line = new Path2D();
  line.addPath(nameEdge());
  if (type.y < bottom) line.addPath(bar(type, LINE));
  // Une illustration étendue n'a pas de filet à ses côtés : il reprend sous elle.
  const from = (isWide ? type : name).y + name.height / 2;
  line.addPath(
    rectangle({
      x: left - LINE,
      y: from,
      width: body + 2 * LINE,
      height: (walker && !isWide ? type.y : bottom) - from + LINE + 1,
    }),
  );
  if (walker) line.addPath(rectangle(text, LINE));
  if (type.y >= bottom) line.addPath(bar(type, LINE));

  if (part === "frame") {
    const plate = new Path2D();
    // Seul le cadre de 2015 s'arrête, arrondi, au-dessus des mentions.
    const corners = partEra(scene, part) === "2015" ? [24, 24, 110, 110] : 6;
    const { x, y, width, height } = frame;
    plate.roundRect(x, y, width, corners === 6 ? Math.max(height, 1932) : height, corners);
    lay(below, plate);
    if (isInverted && !own) {
      below.save();
      below.globalAlpha = 0.9;
      const fill = below.createLinearGradient(x, 0, x + width, 0);
      const [one, two] = [halves?.[0] ?? main, halves?.[1] ?? main];
      fill.addColorStop(0.1, mixed(one.line, "#0e0d11", 0.2));
      fill.addColorStop(0.5, mixed(mixed(one.line, two.line, 0.5), "#0e0d11", 0.55));
      fill.addColorStop(0.9, mixed(two.line, "#0e0d11", 0.2));
      below.fillStyle = fill;
      below.fill(plate);
      below.restore();
    }
    inner(below, plate, { x: 3, y: 5, blur: 5, color: "rgb(255 255 255 / 55%)" });
    inner(below, plate, { x: -5, y: -6, blur: 12, color: "rgb(0 0 0 / 50%)" });
    // Sous une couronne, le cadre ne commence qu'à son pied : le bord de la carte l'entoure.
    if (isCrowned(scene) && corners !== 6) {
      const fade = below.createLinearGradient(0, CROWN_FOOT + 36, 0, CROWN_FOOT + 86);
      fade.addColorStop(0, "#000000");
      fade.addColorStop(1, "transparent");
      below.globalCompositeOperation = "destination-out";
      below.fillStyle = fade;
      below.fillRect(0, 0, SCENE_SIZE.width, CROWN_FOOT + 86);
      below.globalCompositeOperation = "source-over";
    }
  }
  if (part === "line" && isOld) {
    if (isWide) return canvas;
    recess(art, 20);
    below.fillStyle = "#0b0908";
    below.fill(rectangle(art));
  } else if (part === "line") {
    shadowed(below, 22, 6, () => {
      below.fillStyle = tone(below, "line");
      below.fill(line);
    });
    below.fillStyle = tone(below, "line");
    below.fill(line);
    if (isWide) return canvas;
    below.fillStyle = "#0b0908";
    below.fill(rectangle(art, 1));
  }

  if (part === "secondBar") {
    const { x, y, width, height } = secondNameBox(scene);
    const shape = new Path2D();
    // Le bas est plus court que le haut : un quart de cercle creusé de chaque côté.
    shape.moveTo(x, y);
    shape.lineTo(x + width, y);
    shape.lineTo(x + width, y + 14);
    shape.quadraticCurveTo(x + width - 68, y + 14, x + width - 68, y + height);
    shape.lineTo(x + 68, y + height);
    shape.quadraticCurveTo(x + 68, y + 14, x, y + 14);
    shape.closePath();
    const fill = above.createLinearGradient(x, 0, x + width, 0);
    const [edge, middle] = [own ?? "rgb(14 12 14 / 78%)", own ?? "rgb(14 12 14 / 94%)"];
    for (const [stop, color] of [edge, middle, middle, edge].entries())
      fill.addColorStop([0, 0.25, 0.75, 1][stop] ?? 1, color);
    above.fillStyle = fill;
    above.fill(shape);
    outline(above, shape, 15);
    above.lineWidth = 10;
    above.strokeStyle = tone(above, "line");
    above.stroke(shape);
    return canvas;
  }
  if (part === "crown") {
    const shape = crown(name, isFull || isWide ? name.y + name.height + LINE + 17 : CROWN_FOOT);
    if (!isFull && !isWide) {
      const feet = crownFeet(name);
      above.fillStyle = tone(above, "line");
      // Rien ne souligne le bas du pied : il se fond dans le filet.
      above.save();
      above.beginPath();
      above.rect(0, 0, SCENE_SIZE.width, CROWN_FOOT + 126);
      above.clip();
      outline(above, feet, 11, "rgb(14 9 8 / 85%)");
      shadowed(above, 14, 0, () => above.fill(feet));
      inner(above, feet, { x: 0, y: 24, blur: 14, color: "rgb(0 0 0 / 40%)" });
      above.restore();
    }
    above.fillStyle = tone(above, "crown");
    // L'ombre de la couronne tombe sur son pied.
    shadowed(above, 7, 3, () => above.fill(shape));
    // Un grain très fin, plus clair sous le dôme : la couronne est lisse, pas marbrée.
    above.save();
    above.clip(shape);
    above.globalCompositeOperation = "soft-light";
    above.globalAlpha = 0.1;
    lay(above, shape);
    above.globalCompositeOperation = "source-over";
    above.globalAlpha = 1;
    const middle = name.x + name.width / 2;
    above.translate(middle, name.y - 24);
    above.scale(1, 0.34);
    const light = above.createRadialGradient(0, 0, 0, 0, 0, 330);
    light.addColorStop(0, "rgb(255 250 240 / 34%)");
    light.addColorStop(1, "rgb(255 250 240 / 0%)");
    above.fillStyle = light;
    above.fillRect(-400, -600, 800, 1200);
    above.restore();
    inner(above, shape, { x: 1, y: 3, blur: 2, color: "rgb(255 255 255 / 50%)" });
    inner(above, shape, { x: 0, y: -4, blur: 8, color: "rgb(0 0 0 / 22%)" });
    // Sur une grande illustration, la couronne passe devant ; ailleurs, elle s'arrête au bord.
    if (!isFull && !isWide) {
      above.globalCompositeOperation = "destination-out";
      above.fill(rectangle(art, 1));
      above.globalCompositeOperation = "source-over";
    }
  }

  // La matière ne fait que teinter le papier, sauf si la personne baisse le voile.
  const veil = isDark ? scene.veil / 100 : 1 - (1 - scene.veil / 100) ** 1.35;
  /** Un fond de texte : la matière du cadre, voilée de clair ; sur une grande illustration, de sombre. */
  const ink = (each: Material, part: number) => mixed(each.line, "#0e0d11", part);
  const shade = (() => {
    if (own) return own;
    if (isDarkSide(scene) && !isInverted && !isFull) {
      const color = sceneColor(scene);
      if (color === "custom") return mixed(main.low, main.bar, 0.3);
      return BACK_BARS[landColors(scene)?.[0] ?? color];
    }
    if (!isInverted) return mixed(main.low, "#0e0d11", 0.8);
    // Un cadre sombre garde la teinte de ses couleurs, surtout aux bords de la carte.
    const fill = above.createLinearGradient(frame.x, 0, frame.x + frame.width, 0);
    if (part === "textBox") {
      fill.addColorStop(0, ink(halves?.[0] ?? main, 0.72));
      fill.addColorStop(0.5, ink(halves?.[0] ?? main, 0.84));
      fill.addColorStop(1, ink(halves?.[1] ?? main, 0.78));
      return fill;
    }
    const [side, middle] = [
      mixed(main.line, "#0e0d11", 0.34),
      mixed(main.low, "#0e0d11", halves ? 0.42 : 0.6),
    ];
    for (const [stop, color] of [side, middle, middle, side].entries())
      fill.addColorStop([0, 0.25, 0.75, 1][stop] ?? 1, color);
    return fill;
  })();
  const surface = (path: Path2D, fill: string | CanvasGradient, grain = 0.3) => {
    if (isInverted) {
      // Le fond d'un texte sombre est lisse : la matière y ferait des taches.
      above.fillStyle = shade;
      above.fill(path);
      return;
    }
    if (!isFull) lay(above, path);
    above.save();
    above.globalAlpha = veil;
    above.fillStyle = isDark ? shade : fill;
    above.fill(path);
    above.restore();
    // Une couleur choisie reste exacte : aucun grain ne la change.
    if (isFull || own) return;
    // Le papier garde le grain du cadre, en demi-teinte.
    above.save();
    above.globalCompositeOperation = "soft-light";
    // Les vagues du bleu teintent plus que les autres matières.
    above.globalAlpha = main.grain === "water" ? grain / 3 : grain;
    lay(above, path);
    above.restore();
  };
  const strip = (box: Box) => {
    const isNotched = mark !== null && part === "nameBar";
    const shape = isNotched ? notched(box, spot) : bar(box);
    if (isWide && part === "typeBar" && !isInverted) {
      // Sur une illustration étendue, un voile noir : on la devine en haut du bandeau.
      const fill = above.createLinearGradient(0, box.y, 0, box.y + box.height);
      const color = own ?? "#0d0b0c";
      for (const [stop, part] of [0.5, 0.82, 0.97, 1].entries())
        fill.addColorStop(
          stop / 3,
          `${color}${Math.round(part * 255)
            .toString(16)
            .padStart(2, "0")}`,
        );
      above.save();
      above.globalAlpha = Math.min(1, scene.veil / 85);
      above.fillStyle = fill;
      above.fill(shape);
      above.restore();
      inner(above, shape, { x: 2, y: 5, blur: 2, color: "rgb(255 255 255 / 34%)" });
      outline(above, shape, 2, "rgb(0 0 0 / 55%)");
      return;
    }
    if (isWide && part === "nameBar" && !isCrowned(scene)) {
      // Son filet passe devant l'illustration, avec son ombre.
      above.fillStyle = tone(above, "line");
      shadowed(above, 16, 6, () => above.fill(nameEdge()));
    }
    if (isFull) {
      if (isNotched) {
        // L'anneau et le creux du bandeau ont la couleur du filet.
        outline(above, nameEdge(), 6, EDGE);
        above.fillStyle = tone(above, "line");
        above.fill(nameEdge());
      } else outline(above, shape, 2 * LINE - 2, EDGE);
      above.save();
      above.globalCompositeOperation = "destination-out";
      above.fill(shape);
      above.restore();
      above.save();
      above.lineWidth = 9;
      above.strokeStyle = tone(above, "line");
      if (!isNotched) above.stroke(bar(box, 4));
      above.restore();
    }
    surface(shape, isCustomPair || scene.color === "land" ? tone(above, "bar") : main.bar, 0.16);
    if (isDark && !own && scene.layout === "token") {
      // Le bandeau d'un jeton : sa couleur aux deux bouts, le noir au milieu.
      const ends = mixed(halves?.[0].line ?? main.line, "#0e0d11", 0.3);
      const fill = above.createLinearGradient(box.x, 0, box.x + box.width, 0);
      fill.addColorStop(0, ends);
      fill.addColorStop(0.34, "#14130f");
      fill.addColorStop(0.66, "#14130f");
      fill.addColorStop(1, mixed(halves?.[1].line ?? main.line, "#0e0d11", 0.3));
      above.fillStyle = fill;
      above.fill(shape);
    }
    const glow = isDark ? "rgb(255 255 255 / 45%)" : "rgb(255 255 255 / 95%)";
    inner(above, shape, { x: 3, y: 8, blur: 4, color: glow });
    inner(above, shape, { x: 7, y: -2, blur: 9, color: "rgb(30 24 22 / 45%)" });
    inner(above, shape, { x: -5, y: -10, blur: 8, color: "rgb(30 24 22 / 72%)" });
    outline(above, shape, 4);
  };
  /** La plaque d'une force et d'une endurance. */
  const plate = (stats: Box) => {
    const shape = bar(stats);
    shadowed(above, 20, 5, () => {
      lay(above, shape);
    });
    above.fillStyle = own ?? mixed(main.bar, "#ffffff", 0.25);
    above.globalAlpha = own ? 1 : 0.86;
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
    above.fillStyle = isDark ? shade : main.bar;
    above.fill(well);
    inner(above, well, { x: 6, y: 9, blur: 8, color: "rgb(20 16 14 / 72%)" });
    if (!isDark) inner(above, well, { x: -3, y: -5, blur: 4, color: "rgb(255 255 255 / 90%)" });
  };
  /** Chaque bande d'une montée de niveau est plus soutenue que la précédente, et porte son étiquette. */
  const levels = () => {
    for (const [index, { box, range }] of (levelBands(scene) ?? []).entries()) {
      if (!range) continue;
      above.save();
      above.globalAlpha = Math.min(0.48, 0.14 * index);
      above.fillStyle = tone(above, "line");
      above.fillRect(box.x, box.y, box.width, box.height);
      above.restore();
    }
  };
  // Les premiers cadres n'ont ni bandeau ni écusson : les lettres se posent sur la matière.
  if (isOld && part !== "textBox" && part !== "crown" && part !== "stamp") return canvas;
  if (part === "nameBar") strip(name);
  if (part === "typeBar") strip(type);

  if (part === "textBox") {
    const panels = sagaPanels(scene);
    const shape = rectangle(text);
    if (panels) {
      // Le rappel sur toute la largeur et les chapitres ne font qu'une feuille.
      const { strip, panel } = panels;
      const [right, end] = [panel.x + panel.width, panel.y + panel.height];
      shape.moveTo(strip.x, strip.y);
      if (strip.height > 0) {
        shape.lineTo(strip.x + strip.width, strip.y);
        shape.lineTo(strip.x + strip.width, panel.y);
      }
      shape.lineTo(right, panel.y);
      shape.lineTo(right, end);
      shape.lineTo(panel.x, end);
      shape.closePath();
    }
    if (isOld && !isFull) {
      recess(text, 20);
      above.save();
      above.globalAlpha = scene.veil / 100;
      above.fillStyle = tone(above, "paper");
      above.fill(shape);
      above.restore();
      above.save();
      above.globalCompositeOperation = "soft-light";
      above.globalAlpha = own ? 0 : 0.5;
      lay(above, shape);
      above.restore();
      return canvas;
    }
    if (isFull) {
      above.lineWidth = 2 * LINE;
      above.strokeStyle = tone(above, "line");
      above.save();
      const outside = rectangle({ x: 0, y: 0, ...size });
      outside.addPath(shape);
      above.clip(outside, "evenodd");
      above.stroke(shape);
      above.restore();
    }
    if (scene.layout === "token" && !hasText(scene)) {
      // Sans texte, il ne reste du cadre qu'une bande ombrée sur l'illustration.
      above.fillStyle = "rgb(12 10 12 / 46%)";
      above.fill(shape);
      return canvas;
    }
    // Le papier d'une saga est presque blanc.
    const paper =
      sagaChapters(scene) && !panels && !isDark && !own
        ? mixed(main.paper, "#ffffff", 0.5)
        : tone(above, "paper");
    surface(shape, scene.layout === "token" ? main.bar : paper);
    if (isDarkSide(scene) && !isDark && !own && !landColors(scene)) {
      // Le papier d'un verso est plus soutenu que celui d'un recto.
      above.save();
      above.globalAlpha = 0.25;
      above.fillStyle = shade;
      above.fill(shape);
      above.restore();
    }
    inner(above, shape, { x: 5, y: -6, blur: 5, color: "rgb(255 255 255 / 70%)" });
    inner(above, shape, { x: -5, y: 9, blur: 10, color: "rgb(30 24 22 / 60%)" });
    levels();
  }

  if (part === "statsBox" && walker) {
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
    above.fillStyle = own ?? WELL;
    above.fill(well);
  } else if (part === "statsBox" && isSideways(scene)) {
    // La défense d'une bataille : une étoile noire à dix branches, bordée d'argent.
    const star = burst(stats);
    shadowed(above, 14, 4, () => metal(above, star, stats));
    outline(above, star, 3);
    above.fillStyle = own ?? WELL;
    above.fill(
      burst({
        x: stats.x + 15,
        y: stats.y + 15,
        width: stats.width - 30,
        height: stats.height - 30,
      }),
    );
  } else if (part === "statsBox") plate(stats);
  if (part === "stamp") stamp(above, scale, own, logo);
  return canvas;
}

const oval = ({ x, y, width, height }: Box, less = 0): Path2D => {
  const path = new Path2D();
  path.ellipse(x + width / 2, y + height / 2, width / 2 - less, height / 2 - less, 0, 0, 7);
  return path;
};
/** Notre pastille : un ovale irisé au logo de Phyrexian Foundry. Ce n'est pas le sceau des vraies cartes. */
function stamp(
  ctx: CanvasRenderingContext2D,
  scale: number,
  color: string | null,
  logo: CanvasImageSource | null,
) {
  const box = STAMP_BOX;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  ctx.fillStyle = WELL;
  ctx.fill(oval(box));
  const shape = oval(box, 7);
  ctx.save();
  ctx.clip(shape);
  ctx.fillStyle = color ?? "#c9ced6";
  ctx.fillRect(box.x, box.y, box.width, box.height);
  // Les reflets tournent autour du centre, comme sur un métal strié.
  const shine = ctx.createConicGradient(0.6, middle.x, middle.y);
  const hues = color
    ? [0.62, 0, 0.4, 0, 0.7, 0.1, 0.45, 0, 0.62].map((part) => mixed(color, "#ffffff", part))
    : [
        "#ffffff",
        "#6fcbe8",
        "#8fe6a8",
        "#f6ec7c",
        "#ffffff",
        "#f58fb6",
        "#9a92ee",
        "#b8dff2",
        "#ffffff",
      ];
  for (const [index, hue] of hues.entries()) shine.addColorStop(index / (hues.length - 1), hue);
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = shine;
  ctx.fillRect(box.x, box.y, box.width, box.height);
  // De fines rayures, comme gravées.
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 2;
  for (let angle = 0; angle < 360; angle += 5) {
    const turn = (angle * Math.PI) / 180;
    ctx.strokeStyle = angle % 10 === 0 ? "#ffffff" : "#1d2733";
    ctx.beginPath();
    ctx.moveTo(middle.x, middle.y);
    ctx.lineTo(middle.x + Math.cos(turn) * box.width, middle.y + Math.sin(turn) * box.width);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (logo) {
    const size = box.height * 0.74;
    const at = [middle.x - size / 2, middle.y - size / 2, size, size] as const;
    const [inked, context] = sheet(Math.round(SCENE_SIZE.width * scale));
    context.drawImage(logo, ...at);
    context.globalCompositeOperation = "source-in";
    context.fillStyle = "#2b2f3a";
    context.fillRect(...at);
    ctx.globalAlpha = 0.82;
    ctx.drawImage(inked, 0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
  }
  ctx.restore();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgb(255 255 255 / 55%)";
  ctx.stroke(oval(box, 11));
}

const kept = new Map<string, HTMLCanvasElement>();
/** Ce que gardent l'aperçu du recto et celui du verso : au-delà, la mémoire d'un téléphone compte davantage. */
const MAX_KEPT = FRAME_PARTS.length + 4;
/** Un élément ne dépend d'aucun texte ni de sa place : il se redessine seulement quand son aspect change. */
export function framePart(
  part: FramePart,
  scene: Scene,
  width: number,
  logo: CanvasImageSource | null,
): HTMLCanvasElement {
  const key = JSON.stringify([
    part,
    width,
    partStyle(scene, part).color,
    part === "stamp"
      ? logo !== null
      : [
          scene.layout,
          scene.set === "acr",
          scene.era,
          partEra(scene, part),
          sceneColor(scene),
          splitColors(scene),
          landColors(scene),
          scene.color === "custom" && [scene.tint, scene.secondTint],
          scene.veil,
          scene.stats !== "",
          scene.isBorderless,
          hasText(scene),
          isWalker(scene),
          basicSymbol(scene),
          sagaChapters(scene) !== null,
          sagaPanels(scene)?.panel.y,
          levelBands(scene)?.map((band) => band.stats !== ""),
          hasDarkFrame(scene),
          sceneBoxes(scene).type.y,
          isCrowned(scene),
          shownMark(scene),
          isDarkSide(scene),
        ],
  ]);
  const known = kept.get(key);
  if (known) {
    // Le plus récent à la fin : le plus ancien part en premier.
    kept.delete(key);
    kept.set(key, known);
    return known;
  }
  const made = draw(part, scene, width, logo);
  if (width < SCENE_SIZE.width) {
    kept.set(key, made);
    for (const old of [...kept.keys()].slice(0, -MAX_KEPT)) kept.delete(old);
  }
  return made;
}

/** Le filet et le papier du côté droit de la carte. */
export function rightSide(scene: Scene): { line: string; paper: string } {
  const { main, halves } = colorsOf(scene, "line");
  return halves?.[1] ?? main;
}
/** L'étiquette d'une face : claire, ou foncée si elle annonce un recto. */
export const tagColor = (color: SceneColor | "custom", isDark: boolean): string => {
  const known = color === "custom" ? "artifact" : color;
  return isDark ? BACK_BARS[known] : MATERIALS[known].bar;
};

/** La matière du cadre, pour ce qui s'accorde avec lui. */
export const frameMaterial = (scene: Scene): Material => colorsOf(scene, "frame").main;
