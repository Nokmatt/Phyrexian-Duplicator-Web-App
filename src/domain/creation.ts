import type { Card } from "./card.ts";
import { MAX_DECKLIST_LINE_CHARS, parseDecklist } from "./decklist.ts";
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
};

/** Écrit dans la liste à la place d'une extension : « 1 Ma carte (PERSO) 3f9a… ». */
export const CREATION_SET = "perso";
export const CREATION_ID = /^[0-9a-f]{16}$/;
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

export function creationCard({ id, name, typeLine, faces }: Creation): Card {
  return {
    id,
    name,
    set: CREATION_SET,
    number: id,
    lang: "fr",
    typeLine,
    faces: Array.from({ length: faces }, (_, face) => {
      const url = creationUrl(id, face);
      return { name, previewUrl: url, originalUrl: url };
    }),
  };
}

const creationLine = ({ id, name }: Creation, quantity: number) =>
  `${quantity} ${name} (${CREATION_SET.toUpperCase()}) ${id}`;

/** Le nom se retrouve-t-il tel quel une fois écrit dans la liste ? « Ma carte [test] » perdrait sa fin. */
export function isWritableName(name: string): boolean {
  const line = creationLine({ id: "0".repeat(16), name } as Creation, 1);
  const [entry] = parseDecklist(line).entries;
  return line.length <= MAX_DECKLIST_LINE_CHARS && entry?.name === name;
}

/** Ajoute la création au deck principal, quelle que soit la dernière section de la liste. */
export function appendCreation(text: string, creation: Creation, quantity: number): string {
  const line = creationLine(creation, quantity);
  const list = text.trimEnd();
  if (list === "") return line;
  const isMain = parseDecklist(`${list}\n1 x`).entries.at(-1)?.section === "main";
  return `${list}${isMain ? "\n" : "\n\nDeck\n"}${line}`;
}
