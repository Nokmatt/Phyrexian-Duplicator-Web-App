import { expect, test } from "vitest";
import { closestNames } from "../src/domain/closest-name.ts";

const NAMES = ["Goblin Chirurgeon", "Goblin King", "Heat Wave", "Heart Wolf", "Fire // Ice"];

test("107 : un nom lu de travers retrouve les cartes les plus proches", () => {
  expect(closestNames("Solin Uhirurgeon", NAMES, 2)).toEqual(["Goblin Chirurgeon"]);
  expect(closestNames("Deat Wave", NAMES, 1)).toEqual(["Heat Wave"]);
});

test("107 : une lecture sans rapport ou trop courte ne propose rien", () => {
  expect(closestNames("Wet an eee", NAMES, 2)).toEqual([]);
  expect(closestNames("Fir", NAMES, 2)).toEqual([]);
});
