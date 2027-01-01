import { expect, test } from "vitest";
import { isCardImage } from "../src/domain/card.ts";
import { cardGroup } from "../src/domain/card-type.ts";
import {
  appendCreation,
  CREATION_TYPES,
  type Creation,
  creationCard,
  isCreation,
  isWritableName,
} from "../src/domain/creation.ts";
import { parseDecklist } from "../src/domain/decklist.ts";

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
