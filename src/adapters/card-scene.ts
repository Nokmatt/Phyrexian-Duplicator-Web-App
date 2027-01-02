import type { Card } from "../domain/card.ts";
import { cardGroup } from "../domain/card-type.ts";
import { CREATION_TYPES, type CreationType } from "../domain/creation.ts";
import { WHITE_BORDER } from "../domain/dress.ts";
import { isDoubleFaced } from "../domain/faces.ts";
import {
  basicSymbol,
  EMPTY_SCENE,
  hasText,
  isLongText,
  isShortText,
  isWalker,
  levelBands,
  SCENE_LIMITS,
  type Scene,
  sagaPanels,
} from "../domain/scene.ts";
import { hasMark } from "../domain/set-mark.ts";
import { type DetailsOptions, readCardDetails } from "./card-details.ts";
import { fitsFrame } from "./scene-painter.ts";

type Side = { scene: Scene; art: Blob | null };
export type CardWork = Side & { type: CreationType; back: Side | null };
/** « english » : aucun texte français imprimé. « proposed » : il est traduit. « failed » : il ne reste que le nom et le coût. */
export type CardNotice = "english" | "proposed" | "failed" | null;

async function readSide(
  card: Card,
  face: number,
  options: DetailsOptions,
): Promise<{ side: Side; notice: CardNotice }> {
  const details = await readCardDetails(card, face, options).catch(() => null);
  options.signal?.throwIfAborted();
  const shown = card.faces[face];
  const written = details ?? { name: shown?.name ?? card.name, cost: shown?.parts?.[0]?.manaCost };
  const scene: Scene = { ...EMPTY_SCENE, color: details?.color ?? "auto" };
  for (const key of ["name", "cost", "typeText", "rules", "flavor", "stats", "artist"] as const) {
    const text = (written as Partial<Record<typeof key, string | undefined>>)[key];
    if (text) scene[key] = text.slice(0, SCENE_LIMITS[key]);
  }
  // Un terrain enchantement ou artefact garde la pierre des terrains.
  if (details?.title) {
    scene.secondName = scene.name;
    scene.name = details.title.slice(0, SCENE_LIMITS.name);
  }
  const typeText = scene.typeText || (card.typeLine ?? "");
  if (/\b(?:land|terrain)\b/i.test(typeText) && !/\bcreature\b|créature/i.test(typeText))
    scene.color = "land";
  if (details?.isTall) scene.layout = "column";
  else if (cardGroup(card.typeLine) === "tokens" && (details?.look?.era ?? "2015") === "2015")
    scene.layout = "token";
  else if (basicSymbol(scene)) scene.layout = "framed";
  else if (!hasText(scene) && details) scene.layout = "shortText";
  else if (cardGroup(card.typeLine) === "tokens" && isShortText(scene)) scene.layout = "shortText";
  // Une vraie carte garde son cadre et réduit son texte : il ne s'agrandit que si rien d'autre ne tient.
  else if (isLongText(scene) && !levelBands(scene) && !(await fitsFrame(scene))) {
    scene.layout = "longText";
    // Une fenêtre basse couperait les têtes : on garde plutôt le haut de l'illustration.
    scene.art = { ...EMPTY_SCENE.art, y: -0.6 };
  }
  const walker = isWalker(scene);
  // Un planeswalker n'a pas de couronne, et les coins noirs de son illustration sortent de la fenêtre.
  // Sa tête dépasse souvent en haut : on garde le haut de l'image.
  if (walker) scene.art = { ...scene.art, zoom: 1.06, y: -0.9 };
  scene.hasCrown = !walker && (details?.isLegendary ?? false);
  scene.rarity = details?.rarity ?? "common";
  if (details?.side) {
    scene.sideMark = details.side.mark;
    scene.otherFace = details.side.otherFace.slice(0, SCENE_LIMITS.otherFace);
  }
  scene.colorDot = details?.colorDot ?? "";
  const look = details?.look;
  if (look) {
    scene.era = look.era;
    scene.set = look.set;
    scene.hasStamp = details?.side?.hasStamp ?? look.hasStamp;
    if (look.isWhite) scene.parts = { border: { color: WHITE_BORDER } };
    if (!hasMark(look.set) || details?.side?.hasSymbol === false)
      scene.parts = { ...scene.parts, symbol: { isRemoved: true } };
    // Les jetons récents sont déjà à pleine illustration.
    if (face === 0 && cardGroup(card.typeLine) === "battles") scene.layout = "battle";
    else if (look.isFull && !sagaPanels(scene) && scene.layout !== "token")
      scene.layout = "fullArt";
    else if (look.isExtended && scene.layout !== "column") scene.layout = "extendedArt";
    scene.isBorderless = look.isBorderless;
    scene.isInverted = look.isInverted;
    if (scene.set === "acr" && scene.isBorderless && scene.layout === "fullArt") {
      scene.parts = {
        ...scene.parts,
        nameBar: { color: "#f3f4f4" },
        textBox: { color: "#f5f5f5" },
        statsBox: { color: "#83591b" },
        typeBar: { color: "#20334e" },
      };
      scene.veil = 92;
      scene.hasCrown = false;
    }
  }
  return {
    side: { scene, art: details?.art ?? null },
    // Un texte anglais demandé n'étonne personne : rien à signaler.
    notice: !details
      ? "failed"
      : details.isProposed
        ? "proposed"
        : details.isFrench || options.isEnglish
          ? null
          : "english",
  };
}

/** Une carte imprimée, prête pour l'éditeur. `face` absent : la carte entière, verso compris. */
export async function readCardWork(
  card: Card,
  face: number | undefined,
  options: DetailsOptions = {},
): Promise<{ work: CardWork; notice: CardNotice }> {
  const front = await readSide(card, face ?? 0, options);
  const back =
    face === undefined && isDoubleFaced(card) ? await readSide(card, 1, options) : undefined;
  const group = cardGroup(card.typeLine);
  return {
    work: {
      ...front.side,
      type: group in CREATION_TYPES ? (group as CreationType) : "creatures",
      back: back?.side ?? null,
    },
    notice: front.notice ?? back?.notice ?? null,
  };
}
