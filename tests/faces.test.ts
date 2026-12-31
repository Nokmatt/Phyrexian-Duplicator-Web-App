import { describe, expect, it } from "vitest";
import type { Card } from "../src/domain/card.ts";
import { faceOrigin, hasBlurryFace, mixFaces, printedFaces } from "../src/domain/faces.ts";
import { imageSource } from "../src/domain/source.ts";

const face = (url: string) => ({ name: url, previewUrl: url, originalUrl: url });
const card = (id: string, more: Partial<Card> = {}): Card => ({
  id,
  name: "Delver of Secrets // Insectile Aberration",
  set: id,
  number: "1",
  lang: "en",
  lowRes: false,
  faces: [face(`${id}-recto`), face(`${id}-verso`)],
  ...more,
});

describe("cartes à double face", () => {
  it("E5 : le recto d'un tirage et le verso d'un autre gardent chacun leur origine", () => {
    const mixed = mixFaces(card("isd"), card("mid", { lang: "fr", lowRes: true }));
    expect(mixed.faces.map(({ originalUrl }) => originalUrl)).toEqual(["isd-recto", "mid-verso"]);
    expect(faceOrigin(mixed, 0)).toMatchObject({ id: "isd", set: "isd", lang: "en" });
    expect(faceOrigin(mixed, 1)).toMatchObject({ id: "mid", set: "mid", lang: "fr" });
    expect(mixed.id).not.toBe("isd");
  });

  it("E5 : revenir au même tirage des deux côtés rend la carte d'origine", () => {
    const mixed = mixFaces(card("isd"), card("mid"));
    expect(mixFaces(mixed, card("isd"))).toEqual(card("isd"));
    expect(mixFaces(card("mid"), mixed)).toEqual(card("mid"));
    expect(mixFaces(card("neo"), mixed).id).toBe(mixFaces(card("neo"), card("mid")).id);
  });

  it("E5 : chaque face dit sa propre source", () => {
    const gatherer = card("g", {
      faces: ["a", "b"].map((name) =>
        face(`https://gatherer-static.wizards.com/Cards/medium/${name}`),
      ),
    });
    const scryfall = card("s", {
      faces: ["a", "b"].map((name) => face(`https://cards.scryfall.io/png/${name}`)),
    });
    const mixed = mixFaces(scryfall, gatherer);
    expect([imageSource(mixed), imageSource(mixed, 1)]).toEqual(["scryfall", "gatherer"]);
  });

  it("E2+E9 : une seule face imprimée, sauf sur une carte qui n'en a qu'une", () => {
    expect(printedFaces(card("isd"), undefined).map(({ index }) => index)).toEqual([0, 1]);
    expect(printedFaces(card("isd"), 1).map(({ index }) => index)).toEqual([1]);
    const single = card("sol", { faces: [face("sol")] });
    expect(printedFaces(single, 1).map(({ index }) => index)).toEqual([0]);
  });

  it("une face peu nette qui ne s'imprime pas n'est pas signalée", () => {
    const mixed = mixFaces(card("isd"), card("mid", { lowRes: true }));
    expect(hasBlurryFace(mixed, undefined)).toBe(true);
    expect(hasBlurryFace(mixed, 1)).toBe(true);
    expect(hasBlurryFace(mixed, 0)).toBe(false);
  });
});
