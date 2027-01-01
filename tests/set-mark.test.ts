import { expect, test } from "vitest";
import { dressScene } from "../src/domain/dress.ts";
import { changePart, partStyle } from "../src/domain/parts.ts";
import { EMPTY_SCENE } from "../src/domain/scene.ts";
import { ANVIL, markOf, markRarity } from "../src/domain/set-mark.ts";

const edition = (code: string) => ({
  code,
  name: code,
  releasedAt: "2000-01-01",
  era: "1997" as const,
});

test("95 E1 : la carte porte le symbole de son édition, sauf choix contraire", () => {
  expect(markOf(EMPTY_SCENE)).toBeNull();
  const scene = { ...EMPTY_SCENE, set: "dom" };
  expect(markOf(scene)).toBe("dom");
  expect(markOf(changePart(scene, "symbol", { set: "isd" }))).toBe("isd");
  expect(markOf(changePart(scene, "symbol", { set: ANVIL }))).toBeNull();
});

test("95 E3 : une édition sortie sans symbole n'en montre pas, et l'autre le retrouve", () => {
  const old = dressScene(EMPTY_SCENE, edition("4ED"));
  expect(partStyle(old, "symbol").isRemoved).toBe(true);
  expect(partStyle(dressScene(old, edition("USG")), "symbol").isRemoved).toBe(false);
});

test("95 E1 : avant Exodus, le symbole reste noir même sur une rare", () => {
  expect(markRarity("mir", "rare")).toBe("common");
  expect(markRarity("usg", "rare")).toBe("rare");
});
