import { expect, test } from "vitest";
import { dressPart, dressScene, WHITE_BORDER } from "../src/domain/dress.ts";
import type { FrameSet } from "../src/domain/frame-era.ts";
import { changePart, partEra } from "../src/domain/parts.ts";
import { EMPTY_SCENE, sceneBoxes } from "../src/domain/scene.ts";

const fourth: FrameSet = { code: "4ED", name: "Fourth", releasedAt: "1995-04-01", era: "1993" };
const mirage: FrameSet = { code: "MIR", name: "Mirage", releasedAt: "1996-10-08", era: "1997" };

test("91 : une édition habille toute la carte, bord compris, et s'enlève", () => {
  const old = dressScene(EMPTY_SCENE, fourth);
  expect(old).toMatchObject({
    era: "1993",
    set: "4ed",
    parts: { border: { color: WHITE_BORDER } },
  });
  expect(sceneBoxes(old).art).not.toEqual(sceneBoxes(EMPTY_SCENE).art);
  expect(dressScene(old, mirage)).toMatchObject({ era: "1997", parts: {} });
  expect(dressScene(old, null)).toEqual(EMPTY_SCENE);
});

test("91 : une partie suit sa propre édition, jusqu'à ce que la carte en change", () => {
  const mixed = dressPart(changePart(EMPTY_SCENE, "name", { x: 30 }), "name", mirage);
  expect(partEra(mixed, "name")).toBe("1997");
  expect(partEra(mixed, "type")).toBe("2015");
  // Le déplacement reste, le style suit de nouveau la carte.
  expect(dressScene(mixed, fourth).parts.name).toEqual({ x: 30 });
  expect(dressPart(mixed, "name", null).parts).toEqual({ name: { x: 30 } });
});

test("91 : un bord colorié par la personne reste le sien", () => {
  const own = changePart(EMPTY_SCENE, "border", { color: "#123456" });
  expect(dressScene(own, fourth).parts.border).toEqual({ color: "#123456" });
});
