import {
  type Box,
  dotColors,
  type Era,
  hasText,
  isOverArt,
  SCENE_SIZE,
  type Scene,
  sceneBoxes,
} from "./scene.ts";

/** Les éléments d'une carte, du fond vers le dessus. Chacun est un calque. */
export const PARTS = [
  "border",
  "frame",
  "line",
  "art",
  "secondBar",
  "crown",
  "nameBar",
  "sideMark",
  "typeBar",
  "colorDot",
  "textBox",
  "otherFace",
  "statsBox",
  "name",
  "secondName",
  "cost",
  "type",
  "symbol",
  "text",
  "stats",
  "stamp",
  "artist",
] as const;
export type Part = (typeof PARTS)[number];
const isPartId = (id: string): id is Part => (PARTS as readonly string[]).includes(id);

/** Ce que la personne change sur un élément. Rien d'écrit : l'élément est à sa place d'origine. */
export type PartStyle = {
  /** Le décalage, en unités de la scène. */
  x: number;
  y: number;
  /** En pourcentage de sa taille d'origine. */
  scale: number;
  angle: number;
  opacity: number;
  isHidden: boolean;
  isLocked: boolean;
  /** Retiré de la carte et de la liste. Il se rajoute. */
  isRemoved: boolean;
  /** Absente : la couleur du cadre. */
  color: string | null;
  /** Absent : le dessin du cadre entier. `set` retient l'édition choisie. */
  era: Era | null;
  set: string | null;
};
export const PLAIN_PART: PartStyle = {
  x: 0,
  y: 0,
  scale: 100,
  angle: 0,
  opacity: 100,
  isHidden: false,
  isLocked: false,
  isRemoved: false,
  color: null,
  era: null,
  set: null,
};
/** Les champs absents gardent leur valeur d'origine. */
type Changes = { [Key in keyof PartStyle]?: PartStyle[Key] | undefined };
export type PartStyles = { [Key in Part]?: Changes | undefined };

/** Des bornes de sécurité, loin au-delà de ce qui se voit sur une carte. */
export const PART_LIMITS = {
  x: [-10_000, 10_000],
  y: [-10_000, 10_000],
  scale: [1, 10_000],
  angle: [-3_600, 3_600],
  opacity: [0, 100],
} as const;

export const partStyle = ({ parts }: Pick<Scene, "parts">, part: Part): PartStyle =>
  ({ ...PLAIN_PART, ...parts[part] }) as PartStyle;

/** Le dessin que suit cet élément. */
export const partEra = (scene: Pick<Scene, "parts" | "era">, part: Part): Era =>
  partStyle(scene, part).era ?? scene.era;

/** La pastille, née avec le cadre de 2015, accompagne les rares et les mythiques, sauf choix contraire. */
export const hasStamp = ({
  hasStamp,
  rarity,
  era,
}: Pick<Scene, "hasStamp" | "rarity" | "era">): boolean =>
  hasStamp ?? (era === "2015" && (rarity === "rare" || rarity === "mythic"));

/** Cet élément a-t-il un sens sur cette carte ? Un texte vide reste dans la liste : on l'y remplit. */
export function isUsed(scene: Scene, part: Part): boolean {
  if (part === "crown") return scene.hasCrown;
  if (part === "secondBar" || part === "secondName") return scene.secondName.trim() !== "";
  if (part === "sideMark") return scene.sideMark !== null;
  if (part === "colorDot") return dotColors(scene).length > 0;
  if (part === "otherFace") return scene.sideMark !== null && scene.otherFace.trim() !== "";
  if (part === "stamp") return hasStamp(scene);
  if (part === "statsBox") return scene.stats !== "";
  if (isOverArt(scene)) {
    if (part === "frame" || part === "line") return false;
    if (part === "textBox") return scene.layout === "token" || hasText(scene);
  }
  return part !== "textBox" || sceneBoxes(scene).text.height > 0;
}
/** Présent sur la carte et dans la liste. */
export const isPresent = (scene: Scene, part: Part): boolean =>
  isUsed(scene, part) && !partStyle(scene, part).isRemoved;

/** Changer un élément n'écrit que ce qui diffère de l'origine : une carte reste courte à garder. */
export function changePart(scene: Scene, part: Part, next: Partial<PartStyle>): Scene {
  const style = { ...scene.parts[part], ...next };
  for (const key of ["x", "y", "scale", "angle", "opacity"] as const) {
    const value = style[key];
    const [min, max] = PART_LIMITS[key];
    if (value !== undefined) style[key] = Math.min(max, Math.max(min, value));
  }
  const kept: Changes = Object.fromEntries(
    Object.entries(style).filter(([key, value]) => value !== PLAIN_PART[key as keyof PartStyle]),
  );
  const { [part]: _before, ...others } = scene.parts;
  return { ...scene, parts: Object.keys(kept).length > 0 ? { ...others, [part]: kept } : others };
}

/** Retirer, puis rajouter : la couronne et la pastille ont leur propre réglage. */
export function setPresent(scene: Scene, part: Part, isPresent: boolean): Scene {
  if (part === "crown") return { ...scene, hasCrown: isPresent };
  if (part === "stamp") return { ...scene, hasStamp: isPresent };
  return changePart(scene, part, { isRemoved: !isPresent });
}
/** Ce qui peut se rajouter. */
export const missingParts = (scene: Scene): Part[] =>
  PARTS.filter((part) =>
    part === "crown" || part === "stamp"
      ? !isPresent(scene, part)
      : isUsed(scene, part) && partStyle(scene, part).isRemoved,
  );

/** L'ordre de départ : ce que la personne pose passe sur la carte, sous le nom de l'artiste. */
const firstOrder = ({ layers }: Pick<Scene, "layers">): string[] => [
  ...PARTS.slice(0, -1),
  ...layers.map(({ id }) => id),
  "artist",
];

/** Tous les éléments, du fond vers le dessus. Un nouveau se range après celui qui le précède d'habitude. */
export function stackOf(scene: Pick<Scene, "layers" | "order">): string[] {
  const first = firstOrder(scene);
  const stack = [...new Set(scene.order)].filter((id) => first.includes(id));
  for (const [index, id] of first.entries()) {
    if (stack.includes(id)) continue;
    const before = first.slice(0, index).findLast((each) => stack.includes(each));
    stack.splice(before === undefined ? 0 : stack.indexOf(before) + 1, 0, id);
  }
  return stack;
}
/** La liste à l'écran, du dessus vers le fond. */
export const listOf = (scene: Scene): string[] =>
  stackOf(scene)
    .filter((id) => !isPartId(id) || isPresent(scene, id))
    .toReversed();

/** Pose `id` juste devant ou juste derrière `other`. */
export function moveInStack(
  scene: Scene,
  id: string,
  other: string,
  side: "above" | "below",
): Scene {
  if (id === other) return scene;
  const order = stackOf(scene).filter((each) => each !== id);
  const at = order.indexOf(other);
  if (at < 0) return scene;
  order.splice(side === "above" ? at + 1 : at, 0, id);
  return { ...scene, order };
}
/** Un cran devant ou derrière, parmi ce qui se voit. Au bout, rien ne change. */
export function stepInStack(scene: Scene, id: string, step: 1 | -1): Scene {
  const list = listOf(scene);
  const other = list[list.indexOf(id) - step];
  return other ? moveInStack(scene, id, other, step === 1 ? "above" : "below") : scene;
}

/** Ce qui a été dessiné : sa place d'origine, puis son déplacement. */
export type Placed = { id: string; box: Box } & Pick<PartStyle, "x" | "y" | "scale" | "angle">;

/** L'élément sous le doigt : le plus haut, sauf le fond que tout recouvre. */
export function placedAt(placed: readonly Placed[], x: number, y: number): string | null {
  const isInside = ({ box, x: dx, y: dy, scale, angle }: Placed) => {
    const middleX = box.x + box.width / 2;
    const middleY = box.y + box.height / 2;
    const turn = (-angle * Math.PI) / 180;
    const fromX = x - middleX - dx;
    const fromY = y - middleY - dy;
    const back = 100 / scale;
    const localX = (fromX * Math.cos(turn) - fromY * Math.sin(turn)) * back;
    const localY = (fromX * Math.sin(turn) + fromY * Math.cos(turn)) * back;
    return Math.abs(localX) <= box.width / 2 && Math.abs(localY) <= box.height / 2;
  };
  return placed.findLast(isInside)?.id ?? null;
}

/** Le doigt ne déplace pas le fond de la carte : ses réglages le font. */
export const isBackground = (id: string): boolean =>
  id === "border" || id === "frame" || id === "line";

export const isPart = isPartId;
export const WHOLE: Box = { x: 0, y: 0, ...SCENE_SIZE };
/** L'ovale de la pastille, à cheval sur le bas du texte. */
export const STAMP_BOX: Box = { x: 679, y: 1899, width: 142, height: 82 };
