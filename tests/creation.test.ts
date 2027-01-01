import { expect, test } from "vitest";
import { type Card, isCardImage } from "../src/domain/card.ts";
import { cardGroup } from "../src/domain/card-type.ts";
import {
  appendCreation,
  CREATION_TYPES,
  type Creation,
  creationCard,
  isCreation,
  isInvented,
  isWritableName,
  remakeFace,
  replaceWithCreation,
} from "../src/domain/creation.ts";
import { parseDecklist } from "../src/domain/decklist.ts";
import { EMPTY_SCENE } from "../src/domain/scene.ts";

const creation: Creation = {
  id: "0123456789abcdef",
  name: "Chirurgien gobelin",
  typeLine: "Creature",
  createdAt: "2027-01-01T12:00:00.000Z",
  faces: 2,
};

test("54 : une création s'écrit dans la liste et s'y retrouve", () => {
  for (const list of [
    "",
    "4 Sol Ring",
    "4 Sol Ring\n\nTokens\n1 Treasure\n",
    "Sideboard\n1 Forest",
  ]) {
    const { entries } = parseDecklist(appendCreation(list, creation, 3));
    expect(entries).toHaveLength(parseDecklist(list).entries.length + 1);
    const line = entries.at(-1);
    expect(line).toMatchObject({
      quantity: 3,
      name: "Chirurgien gobelin",
      section: "main",
      set: "perso",
      number: creation.id,
    });
    expect(line && isCreation(line)).toBe(true);
  }
});

test("54 : la carte a ses deux faces, et ses images sont admises dans un deck", () => {
  const card = creationCard(creation);
  expect(card.faces.map(({ originalUrl }) => originalUrl)).toEqual([
    "perso:0123456789abcdef/0",
    "perso:0123456789abcdef/1",
  ]);
  expect(card.faces.every(({ originalUrl }) => isCardImage(originalUrl))).toBe(true);
  for (const url of ["perso:../x/0", "perso:0123456789abcdef/2", "perso:0123456789abcdef/0?x"])
    expect(isCardImage(url)).toBe(false);
});

test("54 : un nom que la liste couperait est refusé", () => {
  for (const name of ["Éclair n° 2", "3 Dragons", "Qui // Quoi", "Carte (ma version longue)"])
    expect(isWritableName(name)).toBe(true);
  for (const name of ["", "Ma carte [test]", "Ma carte (ABC)", "Ma carte *F*", "x\ny"])
    expect(isWritableName(name)).toBe(false);
});

test("54 : chaque type proposé rejoint le filtre du même nom", () => {
  for (const [group, typeLine] of Object.entries(CREATION_TYPES))
    expect(cardGroup(typeLine)).toBe(group);
});

const SOL: Card = {
  id: "sol-en",
  oracleId: "oracle-sol",
  name: "Sol Ring",
  set: "cmm",
  number: "1",
  lang: "en",
  typeLine: "Artifact",
  faces: [{ name: "Sol Ring", previewUrl: "sol", originalUrl: "sol" }],
};

test("une carte refaite garde son identité et ses éditions, une carte inventée n'en a aucune", () => {
  const drawn = {
    ...creation,
    id: "0a1b2c3d",
    faces: 1 as const,
    scene: { ...EMPTY_SCENE, cost: "1" },
  };
  const remade = remakeFace({ ...SOL, lowRes: true }, drawn, 0);
  expect(remade).toMatchObject({ oracleId: "oracle-sol", name: "Sol Ring", set: "perso" });
  expect(remade.lowRes).toBeUndefined();
  expect(remade.faces[0]?.originalUrl).toBe("perso:0a1b2c3d/0");
  expect(remade.faces[0]?.parts?.[0]?.manaCost).toBe("{1}");
  expect(isInvented(remade)).toBe(false);
  expect(isInvented(creationCard(drawn))).toBe(true);
});

test("refaire une face laisse l'autre comme elle est", () => {
  const face = (name: string) => ({ name, previewUrl: name, originalUrl: name });
  const double: Card = { ...SOL, name: "Man // Wolf", faces: [face("man"), face("wolf")] };
  const drawn = { ...creation, id: "0a1b2c3d", faces: 1 as const };
  expect(remakeFace(double, drawn, 1).faces.map((each) => each.originalUrl)).toEqual([
    "man",
    "perso:0a1b2c3d/0",
  ]);
  expect(remakeFace(double, drawn, 0).faces.map((each) => each.originalUrl)).toEqual([
    "perso:0a1b2c3d/0",
    "wolf",
  ]);
});

test("58 : le verso dessiné apporte son nom et son coût", () => {
  const back = { ...EMPTY_SCENE, name: "Loup de la lande" };
  const drawn = { ...creation, scene: { ...EMPTY_SCENE, cost: "1r" }, back };
  const [front, other] = creationCard(drawn).faces;
  expect(front).toMatchObject({ name: creation.name, parts: [{ manaCost: "{1}{R}" }] });
  expect(other).toMatchObject({ name: "Loup de la lande", parts: [{ manaCost: "" }] });
  expect(creationCard({ ...drawn, back: EMPTY_SCENE }).faces[1]?.name).toBe(creation.name);
});

test("61 : une création prend la place d'une ligne, sans toucher aux autres", () => {
  const list = "Deck\r\n3 Dragon maison\r\n1 Forest";
  const next = replaceWithCreation(list, 2, creation, 3);
  expect(next).toBe(`Deck\r\n3 Chirurgien gobelin (PERSO) ${creation.id}\r\n1 Forest`);
  expect(replaceWithCreation(list, 9, creation, 3)).toBe(list);
});
