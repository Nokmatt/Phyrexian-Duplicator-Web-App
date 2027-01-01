import { expect, test } from "vitest";
import {
  changeLayer,
  copyLayer,
  hexToRgb,
  imageLayer,
  placeLayer,
  raiseLayer,
  readHex,
  resetLayer,
  rgbToHex,
  textLayer,
} from "../src/domain/layers.ts";

const layers = ["a", "b", "c"].map((id) => textLayer(id, id));
const ids = (list: typeof layers) => list.map(({ id }) => id).join("");

test("60 : un calque monte, descend, et s'arrête aux bouts", () => {
  expect(ids(raiseLayer(layers, "a", 1))).toBe("bac");
  expect(ids(raiseLayer(layers, "c", -1))).toBe("acb");
  expect(raiseLayer(layers, "c", 1)).toBe(layers);
  expect(raiseLayer(layers, "a", -1)).toBe(layers);
  expect(raiseLayer(layers, "z", 1)).toBe(layers);
});

test("60 : changer un calque laisse les autres intacts", () => {
  const next = changeLayer(layers, "b", { opacity: 40 });
  expect(next[1]?.opacity).toBe(40);
  expect(next[0]).toBe(layers[0]);
});

test("60 : une copie se pose juste au-dessus, libre et décalée", () => {
  const locked = changeLayer(layers, "b", { isLocked: true });
  const next = copyLayer(locked, "b", "d");
  expect(ids(next)).toBe("abdc");
  expect(next[2]).toMatchObject({ text: "b", isLocked: false, x: 810, y: 750 });
});

test("60 : les réglages de départ gardent le contenu", () => {
  const text = { ...textLayer("a", "Foil"), size: 300, angle: 45, color: "#112233" };
  expect(resetLayer(text)).toEqual(textLayer("a", "Foil"));
  const image = imageLayer("b", "logo", "data:image/webp;base64,AAAA");
  expect(
    resetLayer({ ...image, x: 3, opacity: 10, shape: "circle", isFlipped: true } as typeof image),
  ).toEqual(image);
});

test("60 : un calque reste sur la carte", () => {
  expect(placeLayer(-40, 5000)).toEqual({ x: 0, y: 2100 });
});

test("60 : HEX et RVB disent la même couleur, une saisie douteuse est refusée", () => {
  for (const raw of ["E5484D", "#e5484d", " #E5484d "]) expect(readHex(raw)).toBe("#e5484d");
  expect(readHex("#e54")).toBe("#ee5544");
  for (const raw of ["", "#12345", "rouge", "#12345g"]) expect(readHex(raw)).toBeNull();
  expect(hexToRgb("#e5484d")).toEqual([229, 72, 77]);
  expect(rgbToHex([229, 72, 77])).toBe("#e5484d");
});
