import { expect, test } from "vitest";
import { imageSource } from "../src/domain/source.ts";

const card = (originalUrl: string) => ({
  id: "1",
  name: "Sol Ring",
  set: "cmm",
  number: "1",
  lang: "fr",
  faces: [{ name: "Sol Ring", previewUrl: originalUrl, originalUrl }],
});

test("la source d'une carte se lit dans l'adresse de son image", () => {
  expect(imageSource(card("https://cards.scryfall.io/png/front/a.png"))).toBe("scryfall");
  expect(imageSource(card("https://gatherer-static.wizards.com/Cards/medium/a.png"))).toBe(
    "gatherer",
  );
});
