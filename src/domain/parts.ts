import { hasLoyaltyCost } from "./card-text.ts";
import {
  adventureOf,
  type Box,
  classLevels,
  dotColors,
  type Era,
  hasText,
  isOverArt,
  isWalker,
  levelBands,
  SCENE_SIZE,
  type Scene,
  sagaChapters,
  sceneBoxes,
} from "./scene.ts";

/** Les éléments d'une carte, du fond vers le dessus. Chacun est un calque. */
export const BADGES = Array.from(
  { length: 16 },
  (_, i) => `badge${i + 1}`,
) as Array<`badge${number}`>;
const counts = new WeakMap<Scene, number>();
function countBadges(scene: Scene) {
  const cached = counts.get(scene);
  if (cached !== undefined) return cached;
  const count = isWalker(scene)
    ? scene.rules.split("\n").filter(hasLoyaltyCost).length
    : (sagaChapters(scene)?.reduce((sum, r) => sum + r.numbers.length, 0) ??
      classLevels(scene)?.filter((r) => r.label).length ??
      levelBands(scene)?.reduce((n, r) => n + (r.range ? (r.stats ? 2 : 1) : 0), 0) ??
      (adventureOf(scene) ? 1 : 0));
  counts.set(scene, count);
  return count;
}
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
  "name",
  "secondName",
  "cost",
  "type",
  "symbol",
  "text",
  ...BADGES,
  // Devant le texte : le fond d'une capacité ne recouvre pas l'écusson.
  "statsBox",
  "stats",
  "stamp",
  "artist",
  "notice",
] as const;
export type Part = (typeof PARTS)[number];
/** Un élément de la carte, ou l'un de ses doubles : « name », puis « name~1 ». */
export type PartId = Part | `${Part}~${number}`;
export const MAX_COPIES = 24;
const isBase = (id: string): id is Part => (PARTS as readonly string[]).includes(id);
export const isCopy = (id: string): boolean =>
  /^[a-zA-Z]+\d*~[1-9]\d?$/.test(id) && isBase(id.split("~")[0] ?? "");
export const isPart = (id: string): id is PartId => isBase(id) || isCopy(id);
export const baseOf = (id: PartId): Part => id.split("~")[0] as Part;

/** Ce qu'écrit chaque élément de texte. */
export const TEXT_FIELDS = {
  name: "name",
  secondName: "secondName",
  otherFace: "otherFace",
  cost: "cost",
  type: "typeText",
  text: "rules",
  stats: "stats",
  artist: "artist",
} as const satisfies Partial<Record<Part, keyof Scene>>;
export type TextPart = keyof typeof TEXT_FIELDS;
export const isTextPart = (part: Part): part is TextPart => part in TEXT_FIELDS;
/** Ceux-là s'écrivent avec des lettres : police, taille et contour se règlent. */
export const hasLetters = (part: Part): boolean =>
  part === "notice" || (isTextPart(part) && part !== "cost");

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
  /** Le texte d'un double. Absent : celui de la carte. */
  text: string | null;
  /** La couleur du contour des lettres. Absente : aucun contour. */
  outline: string | null;
  /** L'épaisseur du contour, en pixels à 600 DPI. */
  outlineWidth: number;
  /** Une de nos polices, ou le nom d'une police de l'ordinateur. Absente : celle d'origine. */
  font: string | null;
  /** La hauteur des lettres, en pixels. Absente : elle suit la place. */
  size: number | null;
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
  text: null,
  outline: null,
  outlineWidth: 6,
  font: null,
  size: null,
};
/** Les champs absents gardent leur valeur d'origine. */
type Changes = { [Key in keyof PartStyle]?: PartStyle[Key] | undefined };
export type PartStyles = { [Key in PartId]?: Changes | undefined };

/** Des bornes de sécurité, loin au-delà de ce qui se voit sur une carte. */
export const PART_LIMITS = {
  x: [-10_000, 10_000],
  y: [-10_000, 10_000],
  scale: [1, 10_000],
  angle: [-3_600, 3_600],
  opacity: [0, 100],
  outlineWidth: [1, 60],
  size: [8, 1_000],
} as const;

export const partStyle = ({ parts }: Pick<Scene, "parts">, part: PartId): PartStyle =>
  ({ ...PLAIN_PART, ...parts[part] }) as PartStyle;

/** Le dessin que suit cet élément. */
export const partEra = (scene: Pick<Scene, "parts" | "era">, part: PartId): Era =>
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
  if (part.startsWith("badge")) return Number(part.slice(5)) <= countBadges(scene);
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
export const isPresent = (scene: Scene, part: PartId): boolean =>
  isUsed(scene, baseOf(part)) && !partStyle(scene, part).isRemoved;

/** Changer un élément n'écrit que ce qui diffère de l'origine : une carte reste courte à garder. */
export function changePart(scene: Scene, part: PartId, next: Partial<PartStyle>): Scene {
  const style = { ...scene.parts[part], ...next };
  for (const key of Object.keys(PART_LIMITS) as (keyof typeof PART_LIMITS)[]) {
    const value = style[key];
    const [min, max] = PART_LIMITS[key];
    if (value !== undefined && value !== null) style[key] = Math.min(max, Math.max(min, value));
  }
  const kept: Changes = Object.fromEntries(
    Object.entries(style).filter(([key, value]) => value !== PLAIN_PART[key as keyof PartStyle]),
  );
  const { [part]: _before, ...others } = scene.parts;
  // Un double existe même quand rien ne le distingue.
  const isKept = Object.keys(kept).length > 0 || isCopy(part);
  return { ...scene, parts: isKept ? { ...others, [part]: kept } : others };
}

/** Les éléments et les calques masqués, tous ensemble. */
export const hiddenOf = (scene: Scene): string[] =>
  listOf(scene).filter((id) =>
    isPart(id)
      ? partStyle(scene, id).isHidden
      : scene.layers.some((e) => e.id === id && e.isHidden),
  );
/** Masque exactement ceux-là, et montre tous les autres. */
export function hideOnly(scene: Scene, hidden: readonly string[]): Scene {
  const layers = scene.layers.map((each) => ({ ...each, isHidden: hidden.includes(each.id) }));
  return listOf(scene)
    .filter(isPart)
    .reduce((side, id) => changePart(side, id, { isHidden: hidden.includes(id) }), {
      ...scene,
      layers,
    });
}

/** Retirer, puis rajouter : la couronne et la pastille ont leur propre réglage. */
export function setPresent(scene: Scene, part: PartId, isPresent: boolean): Scene {
  if (isCopy(part)) {
    const { [part]: _gone, ...parts } = scene.parts;
    return { ...scene, parts };
  }
  if (part === "crown") return { ...scene, hasCrown: isPresent };
  if (part === "stamp") return { ...scene, hasStamp: isPresent };
  if (part === "notice" && isPresent)
    return changePart(scene, part, { isRemoved: false, isHidden: false });
  return changePart(scene, part, { isRemoved: !isPresent });
}
/** Ce qui peut se rajouter. */
export const missingParts = (scene: Scene): Part[] =>
  PARTS.filter((part) =>
    part === "crown" || part === "stamp"
      ? !isPresent(scene, part)
      : isUsed(scene, part) && partStyle(scene, part).isRemoved,
  );

/** Ce qui manque à un élément pour se voir sur cette carte. */
function filled(scene: Scene, part: Part, sample: string): Scene {
  if (part === "secondBar" || part === "secondName") return { ...scene, secondName: sample };
  if (part === "sideMark") return { ...scene, sideMark: "triangle" };
  if (part === "otherFace")
    return {
      ...scene,
      sideMark: scene.sideMark ?? "triangle",
      otherFace: scene.otherFace || "4/4",
    };
  if (part === "colorDot") return { ...scene, colorDot: "R" };
  if (part === "statsBox") return { ...scene, stats: "1/1" };
  if (part === "textBox") return { ...scene, rules: sample };
  return scene;
}
const copiesOf = ({ parts }: Pick<Scene, "parts">): PartId[] =>
  (Object.keys(parts) as PartId[]).filter(isCopy);
/** Tout ce qui peut s'ajouter. Une grande illustration n'a ni plaque ni filet. */
export const addableParts = (scene: Scene): Part[] =>
  PARTS.filter(
    (part) =>
      (!part.startsWith("badge") || isUsed(scene, part)) &&
      (part !== "notice" || !isPresent(scene, part)) &&
      !(isOverArt(scene) && (part === "frame" || part === "line")),
  );
/** Ajoute cet élément : il revient s'il manquait, sinon un double se pose devant lui. */
export function addPart(scene: Scene, part: Part, sample: string): { scene: Scene; id: PartId } {
  if (!isPresent(scene, part)) {
    const back = setPresent(scene, part, true);
    return { scene: isUsed(back, part) ? back : filled(back, part, sample), id: part };
  }
  // Un texte encore vide n'a rien à doubler : il se remplit.
  const isEmpty = isTextPart(part) && scene[TEXT_FIELDS[part]].trim() === "";
  const copies = copiesOf(scene);
  if (isEmpty || copies.length >= MAX_COPIES) return { scene, id: part };
  let number = 1;
  while (copies.includes(`${part}~${number}`)) number += 1;
  const id: PartId = `${part}~${number}`;
  const { isLocked: _l, isHidden: _h, ...style } = partStyle(scene, part);
  // Un peu décalé, pour qu'il se voie.
  const shift = isBackground(part) ? 0 : 60;
  return { scene: changePart(scene, id, { ...style, x: style.x + shift, y: style.y + shift }), id };
}
/** La carte où ce double tient la place de l'élément qu'il double. */
export function asOriginal(scene: Scene, id: PartId): Scene {
  const part = baseOf(id);
  const { text, ...style } = partStyle(scene, id);
  const own = text !== null && isTextPart(part) ? { [TEXT_FIELDS[part]]: text } : {};
  return {
    ...scene,
    ...own,
    ...(part === "text" && text !== null ? { flavor: "" } : {}),
    parts: { ...scene.parts, [part]: { ...style, isRemoved: false } },
  };
}

/** L'ordre de départ : ce que la personne pose passe sur la carte, sous le nom de l'artiste. */
const firstOrder = ({ layers, parts }: Pick<Scene, "layers" | "parts">): string[] => {
  const copies = copiesOf({ parts });
  const withCopies = (part: Part) => [part, ...copies.filter((id) => baseOf(id) === part)];
  return [
    ...PARTS.slice(0, -2).flatMap(withCopies),
    ...layers.map(({ id }) => id),
    ...withCopies("artist"),
    "notice",
  ];
};

/** Tous les éléments, du fond vers le dessus. Un nouveau se range après celui qui le précède d'habitude. */
export function stackOf(scene: Pick<Scene, "layers" | "order" | "parts">): string[] {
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
    .filter((id) => !isPart(id) || isPresent(scene, id))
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

export const WHOLE: Box = { x: 0, y: 0, ...SCENE_SIZE };
/** L'ovale de la pastille, à cheval sur le bas du texte. */
export const STAMP_BOX: Box = { x: 679, y: 1899, width: 142, height: 82 };
