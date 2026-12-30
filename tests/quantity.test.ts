import { describe, expect, it } from "vitest";
import {
  decreaseQuantity,
  increaseQuantity,
  parseQuantity,
  restoreQuantity,
  totalQuantity,
} from "../src/domain/quantity.ts";

describe("parseQuantity", () => {
  it("accepte 0, 1 et 500", () => {
    expect(parseQuantity("0")).toBe(0);
    expect(parseQuantity("1")).toBe(1);
    expect(parseQuantity("500")).toBe(500);
  });
  it("refuse 501, négatif, vide, décimal et texte", () => {
    expect(parseQuantity("501")).toBeNull();
    expect(parseQuantity("-1")).toBeNull();
    expect(parseQuantity("")).toBeNull();
    expect(parseQuantity("1,5")).toBeNull();
    expect(parseQuantity("1.5")).toBeNull();
    expect(parseQuantity("abc")).toBeNull();
    expect(parseQuantity("  ")).toBeNull();
  });
  it("tolère les espaces autour", () => {
    expect(parseQuantity(" 4 ")).toBe(4);
  });
});

describe("bornes", () => {
  it("+ plafonne à 500 et − plancher à 0", () => {
    expect(increaseQuantity(499)).toBe(500);
    expect(increaseQuantity(500)).toBe(500);
    expect(decreaseQuantity(1)).toBe(0);
    expect(decreaseQuantity(0)).toBe(0);
  });
});

describe("restoreQuantity", () => {
  it("reprend la dernière quantité non nulle, sinon 1", () => {
    expect(restoreQuantity(4)).toBe(4);
    expect(restoreQuantity(undefined)).toBe(1);
    expect(restoreQuantity(0)).toBe(1);
  });
});

describe("totalQuantity", () => {
  it("additionne, y compris les zéros", () => {
    expect(totalQuantity([4, 0, 12])).toBe(16);
    expect(totalQuantity([])).toBe(0);
  });
});
