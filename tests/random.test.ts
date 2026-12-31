import { describe, expect, it } from "vitest";
import { drawRandom } from "../src/domain/random.ts";

describe("tirage au hasard", () => {
  const items = ["a", "b", "c", "d"];

  it("ne répète rien tant qu'il reste assez de visuels", () => {
    for (let trial = 0; trial < 50; trial += 1)
      expect([...drawRandom(items, 4)].sort()).toEqual(items);
  });

  it("répète le moins possible au-delà", () => {
    const drawn = drawRandom(items, 10);
    expect(drawn).toHaveLength(10);
    for (const item of items) {
      const times = drawn.filter((each) => each === item).length;
      expect(times === 2 || times === 3).toBe(true);
    }
  });

  it("n'utilise un visuel à éviter que faute d'autre", () => {
    for (let trial = 0; trial < 50; trial += 1)
      expect(drawRandom(items, 1, { avoid: (item) => item !== "c" })).toEqual(["c"]);
    expect(drawRandom(["a"], 1, { avoid: () => true })).toEqual(["a"]);
  });

  it("ne tire rien quand aucun visuel ne passe les filtres", () => {
    expect(drawRandom([], 3)).toEqual([]);
  });
});
