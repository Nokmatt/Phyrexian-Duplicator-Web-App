import { expect, it } from "vitest";
import { readTyped } from "../src/ui/Range.tsx";

it("89 : une valeur écrite à la main accepte la virgule, le signe et l'unité", () => {
  for (const [text, value] of [
    ["150", 150],
    ["12,5", 12.5],
    ["12.5 %", 12.5],
    ["-45°", -45],
    ["−3", -3],
    ["5,", 5],
  ] as const)
    expect(readTyped(text)).toBe(value);
  for (const text of ["", "-", ",", "abc", "1 2", "1e3", "--4"]) expect(readTyped(text)).toBeNull();
});
