import { expect, it } from "vitest";
import { nameOf } from "../src/adapters/read-name.ts";

const words = (...list: [string, number][]) =>
  list.map(([text, confidence]) => ({ text, confidence }));
const read = (...list: [string, number][]) => nameOf(words(...list))?.text;

it("95 : garde le nom, pas ce que le cadre et le coût de mana font lire autour", () => {
  expect(read(["|", 40], ["Ogre’s", 90], ["Cleaver", 92], ["(2)", 60], ["©", 20])).toBe(
    "Ogre's Cleaver",
  );
  expect(read(["À", 80], ["la", 90], ["dérive", 91])).toBe("À la dérive");
  expect(read(["Ajani,", 95], ["Mentor", 96], ["of", 96], ["Heroes", 96], ["4", 70])).toBe(
    "Ajani, Mentor of Heroes",
  );
});

it("95 : rien de lisible ne donne aucun nom", () => {
  expect(read()).toBeUndefined();
  expect(read(["|", 90], ["4", 95])).toBeUndefined();
  expect(read(["Sol", 10], ["Ring", 12])).toBeUndefined();
});

it("95 : un nom à moitié lu n'est pas sûr", () => {
  const half = nameOf(words(["Geyadrone", 12], ["Dihada", 96]));
  expect(half?.text).toBe("Dihada");
  expect(half?.confidence).toBeLessThan(50);
});
