import type { SceneColor, SideMark } from "../domain/scene.ts";

/** Le rayon de l'anneau, sur la carte. */
export const MARK_RADIUS = 60;
const LIGHT = "#f6f4ef";
const DARK = "#131013";

/** Le contour de l'indicateur : un rond, ou une goutte pointue à gauche pour deux faces au choix. */
export function markShape(
  mark: SideMark,
  { x, y }: { x: number; y: number },
  radius = MARK_RADIUS,
): Path2D {
  const path = new Path2D();
  if (mark !== "modalFront" && mark !== "modalBack") {
    path.arc(x, y, radius, 0, 2 * Math.PI);
    return path;
  }
  // Le filet et le contour gardent leur épaisseur à la pointe.
  const tip = x - MARK_RADIUS * 1.44 - (radius - MARK_RADIUS) * 1.1;
  path.moveTo(tip, y);
  path.quadraticCurveTo(x - radius * 1.02, y - radius * 0.34, x - radius * 0.6, y - radius * 0.8);
  path.arc(x, y, radius, Math.PI * 1.295, Math.PI * 0.705);
  path.quadraticCurveTo(x - radius * 1.02, y + radius * 0.34, tip, y);
  path.closePath();
  return path;
}

type Point = readonly [number, number];
function polygon(points: readonly Point[]): Path2D {
  const path = new Path2D();
  for (const point of points) path.lineTo(...point);
  path.closePath();
  return path;
}
/** Une étoile régulière, du rayon `far` au rayon `near`. */
const star = (count: number, far: number, near: number) =>
  polygon(
    Array.from({ length: count * 2 }, (_, index) => {
      const turn = (index * Math.PI) / count - Math.PI / 2;
      const radius = index % 2 === 0 ? far : near;
      return [Math.cos(turn) * radius, Math.sin(turn) * radius] as const;
    }),
  );
const disc = (radius: number, x = 0, y = 0) => {
  const path = new Path2D();
  path.arc(x, y, radius, 0, 2 * Math.PI);
  return path;
};
const triangle = (x: number, size: number, isDown = false): Path2D => {
  const way = isDown ? -1 : 1;
  return polygon([
    [x, -size * way],
    [x + size * 1.08, size * 0.76 * way],
    [x - size * 1.08, size * 0.76 * way],
  ]);
};

/** L'indicateur d'une carte double face, près du nom. Nos propres dessins, aux proportions des vrais. */
export function drawMark(
  ctx: CanvasRenderingContext2D,
  mark: SideMark,
  middle: { x: number; y: number },
  color: string | null,
) {
  const isModal = mark === "modalFront" || mark === "modalBack";
  ctx.save();
  ctx.fillStyle = DARK;
  ctx.fill(markShape(mark, middle, MARK_RADIUS + 3));
  ctx.fillStyle = LIGHT;
  ctx.fill(markShape(mark, middle));
  if (isModal) {
    ctx.fillStyle = DARK;
    ctx.fill(markShape(mark, middle, MARK_RADIUS - 7));
  }
  const inside = markShape(mark, middle, MARK_RADIUS - (isModal ? 10 : 8));
  const { x, y } = middle;
  if (isModal) {
    const isFront = mark === "modalFront";
    const fill = ctx.createRadialGradient(x - 8, y, 14, x - 8, y, 62);
    fill.addColorStop(0, isFront ? "#ffffff" : "#aaa39b");
    fill.addColorStop(0.55, isFront ? "#f1efec" : "#a19a92");
    fill.addColorStop(1, isFront ? "#a9a5a2" : "#6c6661");
    ctx.fillStyle = fill;
  } else ctx.fillStyle = DARK;
  ctx.fill(inside);
  ctx.clip(inside);
  ctx.translate(x, y);
  ctx.fillStyle = color ?? (mark === "modalFront" ? DARK : LIGHT);
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineJoin = "round";
  ctx.lineWidth = 5;
  const solid = (path: Path2D) => {
    ctx.fill(path);
    ctx.stroke(path);
  };
  switch (mark) {
    case "triangle":
    case "back":
      solid(triangle(0, 25, mark === "back"));
      break;
    case "modalFront":
      solid(triangle(-3, 24));
      break;
    case "modalBack":
      ctx.lineWidth = 3;
      solid(triangle(-27, 19));
      solid(triangle(17, 19, true));
      break;
    case "sun":
      ctx.fill(disc(48));
      ctx.fillStyle = DARK;
      ctx.fill(star(14, 47, 37));
      ctx.fillStyle = color ?? "#efe6c8";
      ctx.fill(disc(31));
      break;
    case "moon":
      ctx.fill(disc(43, -2));
      ctx.fillStyle = DARK;
      ctx.fill(disc(40, 12));
      break;
    case "compass": {
      ctx.lineWidth = 6;
      ctx.stroke(disc(25));
      ctx.fill(star(4, 50, 11));
      ctx.fillStyle = DARK;
      ctx.fill(disc(7));
      break;
    }
    case "land":
      solid(
        polygon([
          [-36, 24],
          [-14, -24],
          [0, -2],
          [13, -15],
          [36, 24],
        ]),
      );
      break;
    case "spark": {
      const cap = new Path2D();
      cap.arc(0, -3, 27, Math.PI * 1.08, Math.PI * 1.92);
      cap.closePath();
      ctx.fill(cap);
      solid(
        polygon([
          [-34, 1],
          [34, 1],
          [0, 36],
        ]),
      );
      break;
    }
    case "flame": {
      // Trois flammes, et non le symbole des planeswalkers.
      const fire = new Path2D();
      fire.moveTo(0, 40);
      fire.bezierCurveTo(-34, 30, -38, 4, -25, -22);
      fire.quadraticCurveTo(-20, -8, -13, -4);
      fire.quadraticCurveTo(-15, -28, 2, -44);
      fire.quadraticCurveTo(4, -22, 14, -4);
      fire.quadraticCurveTo(21, -10, 25, -22);
      fire.bezierCurveTo(38, 4, 34, 30, 0, 40);
      fire.closePath();
      ctx.fill(fire);
      break;
    }
    case "fanClosed":
      for (const [top, bottom] of [
        [-4, -3],
        [10, 4],
        [24, 10],
      ] as const)
        solid(
          polygon([
            [top - 4, -42],
            [top + 5, -41],
            [bottom - 8, 38],
            [bottom - 12, 38],
          ]),
        );
      break;
    case "fanOpen":
      for (let blade = -3; blade <= 3; blade += 1) {
        ctx.save();
        ctx.translate(0, 32);
        ctx.rotate(blade * 0.4);
        ctx.lineWidth = 2;
        solid(
          polygon([
            [-2, -10],
            [-12, -66],
            [12, -66],
            [2, -10],
          ]),
        );
        ctx.restore();
      }
      break;
  }
  ctx.restore();
}

const DOTS: Partial<Record<SceneColor, string>> = {
  white: "#f5f2ec",
  blue: "#1273b3",
  black: "#2c2a2b",
  red: "#e1482c",
  green: "#1f7a4d",
};
/** La pastille de couleur devant le type, partagée entre ses couleurs. */
export function drawDot(
  ctx: CanvasRenderingContext2D,
  colors: SceneColor[],
  { x, y }: { x: number; y: number },
  color: string | null,
) {
  ctx.save();
  ctx.fillStyle = DARK;
  ctx.fill(disc(27, x, y));
  const share = (2 * Math.PI) / colors.length;
  // À deux, la coupure est en biais ; à trois, la première est en haut.
  const start = colors.length === 2 ? Math.PI * 0.75 : -Math.PI / 2 - share / 2;
  for (const [index, each] of colors.entries()) {
    ctx.fillStyle = color ?? DOTS[each] ?? LIGHT;
    ctx.beginPath();
    if (colors.length > 1) ctx.moveTo(x, y);
    ctx.arc(x, y, 23, start + index * share, start + (index + 1) * share);
    ctx.fill();
  }
  ctx.restore();
}
