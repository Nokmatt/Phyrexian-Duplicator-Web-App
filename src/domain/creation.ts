import type { Card } from "./card.ts";
import { cardGroup } from "./card-type.ts";
import { MAX_DECKLIST_LINE_CHARS, parseDecklist } from "./decklist.ts";
import { faceOrigin, isDoubleFaced, mixFaces, type OnlyFace } from "./faces.ts";
import { readCost } from "./mana.ts";
import type { Scene } from "./scene.ts";

/** Une carte faite par la personne, avec ses propres images. Elle n'existe sur aucun site. */
export type Creation = {
  id: string;
  name: string;
  /** Type en anglais, comme sur Scryfall : les filtres du deck le lisent déjà. */
  typeLine: string;
  createdAt: string;
  /** Une ou deux faces. */
  faces: 1 | 2;
  /** Le dessin d'une carte faite dans l'éditeur, pour la reprendre. */
  scene?: Scene | undefined;
  back?: Scene | undefined;
  /** La carte qu'elle refait, et sa face : son visuel se propose avec les autres. */
  of?: { oracleId: string; face: 0 | 1 } | undefined;
};

/** Écrit dans la liste à la place d'une extension : « 1 Ma carte (PERSO) 3f9a07c2 ». */
export const CREATION_SET = "perso";
/** Huit signes, pour une liste lisible. Les premières cartes en ont seize. */
export const CREATION_ID = /^[0-9a-f]{8}(?:[0-9a-f]{8})?$/;
export const MAX_CREATION_NAME = 100;

/** Les types proposés, dans l'ordre des filtres du deck. */
export const CREATION_TYPES = {
  creatures: "Creature",
  planeswalkers: "Planeswalker",
  battles: "Battle",
  instants: "Instant",
  sorceries: "Sorcery",
  artifacts: "Artifact",
  enchantments: "Enchantment",
  lands: "Land",
  tokens: "Token",
  kindred: "Kindred",
  planes: "Plane",
  phenomena: "Phenomenon",
  schemes: "Scheme",
  conspiracies: "Conspiracy",
  dungeons: "Dungeon",
  vanguards: "Vanguard",
} as const;
export type CreationType = keyof typeof CREATION_TYPES;

/** L'adresse d'une image gardée par ce navigateur. */
export const creationUrl = (id: string, face: number) => `perso:${id}/${face}`;
export const isCreation = ({ set }: { set?: string | undefined }) => set === CREATION_SET;

/** Une carte inventée n'a aucune édition ailleurs. Un visuel refait, lui, garde l'identité de sa carte. */
export const isInvented = ({ id, oracleId }: Pick<Card, "id" | "oracleId">) =>
  oracleId === `${CREATION_SET}:${id}`;

export const remadeFaces = ({ id, name: main, faces, scene, back }: Creation) =>
  Array.from({ length: faces }, (_, face) => {
    const url = creationUrl(id, face);
    const name = (face === 1 && back?.name.trim()) || main;
    // Une image toute faite porte déjà son coût : rien à écrire au-dessus.
    const manaCost = readCost((face === 1 ? back : scene)?.cost ?? "") ?? "";
    return { name, previewUrl: url, originalUrl: url, parts: [{ name, manaCost }] };
  });

/** Le visuel refait d'une carte du deck, face par face : ses règles et ses éditions restent les siennes. */
export function remakeFace(card: Card, creation: Creation, face: OnlyFace): Card {
  const [drawn] = remadeFaces(creation);
  if (!drawn) return card;
  const { back: _back, lowRes: _lowRes, ...rest } = card;
  const remade: Card = {
    ...rest,
    id: creation.id,
    set: CREATION_SET,
    number: creation.id,
    faces: isDoubleFaced(card) ? [drawn, drawn] : [drawn],
  };
  if (!isDoubleFaced(card)) return remade;
  return face === 0 ? mixFaces(remade, card) : mixFaces(card, remade);
}

/** Une création proposée pour une carte du deck, et la face qu'elle y remplace. */
export type Remade = { creation: Creation; face: OnlyFace };

const sameName = (a: string, b: string | undefined) =>
  b !== undefined && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Les créations faites pour cette carte. Les plus anciennes n'ont pas de lien : leur nom le dit,
 * ou leur présence sur un des exemplaires (`used`).
 */
export function remadesOf(
  card: Card,
  creations: readonly Creation[],
  used: readonly Card[],
): Remade[] {
  const sides = isDoubleFaced(card) ? ([0, 1] as const) : ([0] as const);
  return creations.flatMap((creation) => {
    const { id, name, of } = creation;
    const isOf = (face: OnlyFace) =>
      used.some((each) => faceOrigin(each, face).id === id) ||
      (of
        ? of.oracleId === card.oracleId && of.face === face
        : sameName(name, card.faces[face]?.name) || (face === 0 && sameName(name, card.name)));
    const face = sides.find(isOf);
    return face === undefined ? [] : [{ creation, face }];
  });
}

/** `isWhole` : toute la carte est visée, un verso dessiné avec le recto vient donc aussi. */
export function applyRemade(card: Card, { creation, face }: Remade, isWhole: boolean): Card {
  const remade = remakeFace(card, creation, face);
  if (!isWhole || creation.faces === 1 || !isDoubleFaced(card)) return remade;
  const { back: _back, ...rest } = remade;
  const { id } = creation;
  return { ...rest, id, set: CREATION_SET, number: id, faces: remadeFaces(creation) };
}

export function creationCard(creation: Creation): Card {
  const { id, name, typeLine } = creation;
  return {
    id,
    oracleId: `${CREATION_SET}:${id}`,
    name,
    set: CREATION_SET,
    number: id,
    lang: "fr",
    typeLine,
    faces: remadeFaces(creation),
  };
}

const creationLine = ({ id, name }: Creation, quantity: number) =>
  `${quantity} ${name} (${CREATION_SET.toUpperCase()}) ${id}`;

/** Écrit la création à la place d'une ligne de la liste, sans toucher aux autres. */
export function replaceWithCreation(
  text: string,
  line: number,
  creation: Creation,
  quantity: number,
): string {
  const parts = text.split(/(\r?\n)/);
  const index = (line - 1) * 2;
  if (line < 1 || parts[index] === undefined) return text;
  return parts.with(index, creationLine(creation, quantity)).join("");
}

/** Le nom se retrouve-t-il tel quel une fois écrit dans la liste ? « Ma carte [test] » perdrait sa fin. */
export function isWritableName(name: string): boolean {
  const line = creationLine({ id: "0".repeat(16), name } as Creation, 1);
  const [entry] = parseDecklist(line).entries;
  return line.length <= MAX_DECKLIST_LINE_CHARS && entry?.name === name;
}

/** Ajoute la création à sa section, quelle que soit la dernière section de la liste. */
export const appendCreation = (text: string, creation: Creation, quantity: number): string =>
  cardGroup(creation.typeLine) === "tokens"
    ? [text.trimEnd(), "Tokens", creationLine(creation, quantity)].filter(Boolean).join("\n")
    : appendCard(text, creationLine(creation, quantity));
/** Écrit cette ligne parmi les cartes du deck, même quand la liste finit par ses jetons. */
export function appendCard(text: string, line: string): string {
  const list = text.trimEnd();
  if (list === "") return line;
  const isMain = parseDecklist(`${list}\n1 x`).entries.at(-1)?.section === "main";
  return `${list}${isMain ? "\n" : "\n\nDeck\n"}${line}`;
}
