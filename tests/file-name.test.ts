import { expect, test } from "vitest";
import { cardFileName } from "../src/domain/file-name.ts";

test.each([
  ["Chirurgienne gobeline", "Chirurgienne gobeline.png"],
  ['A/B:C*D?E"F<G>H|I\\J.\u0001 ', "A B C D E F G H I J.png"],
  ["Nom...  ", "Nom.png"],
  ["CON", "carte CON.png"],
  ["nul.fin", "carte nul.fin.png"],
  ["Connie", "Connie.png"],
  ["", "carte.png"],
  ["///", "carte.png"],
])("57 E3 : « %s » donne un nom de fichier accepté partout", (name, file) => {
  expect(cardFileName(name, "png")).toBe(file);
});

test("57 E3 : 80 signes au plus, sans couper un signe en deux", () => {
  expect(cardFileName("a".repeat(120), "png")).toBe(`${"a".repeat(80)}.png`);
  expect(cardFileName("🐉".repeat(120), "png")).toBe(`${"🐉".repeat(80)}.png`);
});

test("57 E4 : le verso garde son mot, même après un nom très long", () => {
  expect(cardFileName("Nom", "jpg", "(verso)")).toBe("Nom (verso).jpg");
  const long = "a".repeat(100);
  expect(cardFileName(long, "png", "(verso)")).toBe(`${"a".repeat(72)} (verso).png`);
  expect(cardFileName(long, "png", "(verso)")).not.toBe(cardFileName(long, "png"));
});
