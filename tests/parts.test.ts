import { expect, test } from "vitest";
import { textLayer } from "../src/domain/layers.ts";
import {
  changePart,
  listOf,
  missingParts,
  moveInStack,
  partStyle,
  placedAt,
  setPresent,
  stackOf,
  stepInStack,
} from "../src/domain/parts.ts";
import { EMPTY_SCENE, type Scene } from "../src/domain/scene.ts";

const scene: Scene = { ...EMPTY_SCENE, stats: "2/2", layers: [textLayer("a", "Foil")] };

test("90 : la liste va du dessus vers le fond, calques de la personne compris", () => {
  const list = listOf(scene);
  expect(list.slice(0, 4)).toEqual(["notice", "artist", "a", "stats"]);
  expect(list.at(-1)).toBe("border");
  // Une commune n'a ni pastille ni couronne : elles se rajoutent.
  expect(missingParts(scene)).toEqual(["crown", "stamp"]);
  expect(listOf({ ...scene, rarity: "rare" })).toContain("stamp");
});

test("90 : un élément se retire, se rajoute, et la pastille suit le choix de la personne", () => {
  const without = setPresent(scene, "textBox", false);
  expect(listOf(without)).not.toContain("textBox");
  expect(missingParts(without)).toContain("textBox");
  expect(setPresent(without, "textBox", true).parts).toEqual({});
  const rare = setPresent({ ...scene, rarity: "rare" }, "stamp", false);
  expect(listOf(rare)).not.toContain("stamp");
  expect(listOf(setPresent(scene, "stamp", true))).toContain("stamp");
});

test("90 : un ordre choisi reste, et un nouveau calque y trouve sa place", () => {
  const moved = moveInStack(scene, "a", "art", "below");
  expect(stackOf(moved).indexOf("a")).toBe(stackOf(moved).indexOf("art") - 1);
  const more = { ...moved, layers: [...moved.layers, textLayer("b", "Deux")] };
  expect(stackOf(more).indexOf("b")).toBe(stackOf(more).indexOf("a") + 1);
  // Un calque disparu ne laisse pas de trou.
  expect(stackOf({ ...moved, layers: [] })).not.toContain("a");
  expect(moveInStack(scene, "a", "zz", "above")).toBe(scene);
});

test("90 : un cran saute ce qui ne se voit pas, et s'arrête au bout", () => {
  const up = stepInStack(scene, "stats", 1);
  expect(listOf(up).slice(0, 4)).toEqual(["notice", "artist", "stats", "a"]);
  expect(stepInStack(scene, "notice", 1)).toBe(scene);
});

test("90 : seul ce qui change s'écrit, dans des bornes sûres", () => {
  const next = changePart(scene, "name", { x: 20, scale: 100_000 });
  expect(next.parts).toEqual({ name: { x: 20, scale: 10_000 } });
  expect(partStyle(next, "name").opacity).toBe(100);
  expect(changePart(next, "name", { x: 0, scale: 100 }).parts).toEqual({});
});

test("90 : le doigt touche l'élément du dessus, même tourné ou déplacé", () => {
  const plain = { x: 0, y: 0, scale: 100, angle: 0 };
  const placed = [
    { ...plain, id: "border", box: { x: 0, y: 0, width: 1500, height: 2100 } },
    { ...plain, id: "name", box: { x: 100, y: 100, width: 400, height: 40 }, y: 500, angle: 90 },
  ];
  expect(placedAt(placed, 300, 470)).toBe("name");
  expect(placedAt(placed, 120, 620)).toBe("border");
  expect(placedAt(placed, -5, 0)).toBeNull();
});
