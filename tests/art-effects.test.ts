import { describe, expect, it } from "vitest";
import {
  type ArtEffects,
  applyEffects,
  EFFECTS,
  enlarged,
  hasEffects,
  MOODS,
  moodOf,
  type Pixels,
} from "../src/domain/art-effects.ts";

const flat = (width: number, height: number, color: readonly number[]): Pixels => ({
  width,
  height,
  data: Uint8ClampedArray.from({ length: 4 * width * height }, (_, i) =>
    i % 4 === 3 ? 255 : (color[i % 4] ?? 0),
  ),
});
const at = ({ data, width }: Pixels, x: number, y: number) => [
  ...data.slice(4 * (y * width + x), 4 * (y * width + x) + 3),
];
const after = (effects: ArtEffects, color: readonly number[] = [150, 100, 60]) => {
  const pixels = flat(41, 41, color);
  applyEffects(pixels, effects);
  return pixels;
};

describe("les effets de l'illustration", () => {
  it("133 E1 : sans réglage, aucun point ne change", () => {
    expect(at(after({}), 20, 20)).toEqual([150, 100, 60]);
    expect(hasEffects({ vignette: 0, glowColor: "#ffffff" })).toBe(false);
    for (const id of EFFECTS) expect(hasEffects({ [id]: 10 })).toBe(true);
  });
  it("133 E1 : le vignettage assombrit les coins et laisse le centre", () => {
    const dark = after({ vignette: 100 });
    expect(at(dark, 20, 20)).toEqual([150, 100, 60]);
    expect(Math.max(...at(dark, 0, 0))).toBeLessThan(25);
  });
  it("133 E1 : chaque réglage va dans le sens de son nom", () => {
    const [red = 0, green = 0, blue = 0] = at(after({ saturation: -100 }), 20, 20);
    expect([green, blue]).toEqual([red, red]);
    const [warm = 0, , cold = 0] = at(after({ warmth: 60 }), 20, 20);
    expect(warm).toBeGreaterThan(150);
    expect(cold).toBeLessThan(60);
    expect(at(after({ light: 50 }), 20, 20)[0]).toBeGreaterThan(150);
    expect(at(after({ contrast: 50 }), 20, 20)[2]).toBeLessThan(60);
    expect(at(after({ light: 100 }, [0, 0, 0]), 20, 20)).toEqual([0, 0, 0]);
    const glowing = at(after({ glow: 100, glowColor: "#0000ff" }, [220, 220, 200]), 20, 20);
    expect(glowing[2]).toBeGreaterThan(240);
    expect(glowing[0]).toBe(220);
  });
  it("133 E1 : le grain est le même à chaque dessin", () => {
    expect(after({ grain: 80 }).data).toEqual(after({ grain: 80 }).data);
    expect(new Set(after({ grain: 80 }).data).size).toBeGreaterThan(10);
  });
  it("133 E2 : une ambiance se reconnaît, et n'en est plus une dès qu'on la retouche", () => {
    expect(moodOf()).toBe("none");
    expect(moodOf(MOODS.fire)).toBe("fire");
    expect(moodOf({ ...MOODS.fire, glow: 10 })).toBeNull();
  });
  it("134 E1 : un agrandissement garde les aplats et rend les bords plus francs", () => {
    const plain = flat(8, 8, [90, 120, 30]);
    const big = enlarged(plain, { x: 1, y: 1, width: 6, height: 6 }, { width: 30, height: 30 });
    expect([...big.slice(0, 4)]).toEqual([90, 120, 30, 255]);
    const edge = flat(8, 8, [0, 0, 0]);
    for (let y = 0; y < 8; y += 1)
      for (let x = 4; x < 8; x += 1) edge.data.set([200, 200, 200], 4 * (y * 8 + x));
    const row = enlarged(edge, { x: 0, y: 0, width: 8, height: 8 }, { width: 80, height: 80 });
    const shades = Array.from({ length: 80 }, (_, x) => row[4 * (40 * 80 + x)] ?? 0);
    // Un fondu ordinaire prendrait dix points : celui-ci en prend moins.
    expect(shades.filter((shade) => shade > 20 && shade < 180).length).toBeLessThan(9);
  });
});
