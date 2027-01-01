import { describe, expect, it } from "vitest";
import type { Card } from "../src/domain/card.ts";
import { applyRemade, type Creation, remadesOf } from "../src/domain/creation.ts";

const side = (name: string) => ({ name, previewUrl: `${name}.jpg`, originalUrl: `${name}.png` });
const card = (names: string[]): Card => ({
  id: names.join(),
  oracleId: `o-${names[0]}`,
  name: names.join(" // "),
  set: "abc",
  number: "1",
  lang: "en",
  faces: names.map(side),
});
const made = (id: string, name: string, more: Partial<Creation> = {}): Creation => ({
  id,
  name,
  typeLine: "Artifact",
  createdAt: "2027-01-01T00:00:00.000Z",
  faces: 1,
  ...more,
});
const ids = (...args: Parameters<typeof remadesOf>) =>
  remadesOf(...args).map(({ creation, face }) => [creation.id, face]);

describe("88 : les visuels refaits d'une carte", () => {
  it("se retrouvent par leur lien, leur nom, ou le deck, jamais ceux d'une autre carte", () => {
    const ring = card(["Anneau"]);
    const linked = made("a", "Nom français", { of: { oracleId: "o-Anneau", face: 0 } });
    const named = made("b", "anneau");
    const other = made("c", "Anneau", { of: { oracleId: "o-Autre", face: 0 } });
    const used = made("d", "Sans lien");
    const all = [linked, named, other, used];
    expect(ids(ring, all, [])).toEqual([
      ["a", 0],
      ["b", 0],
    ]);
    const shown = applyRemade(ring, { creation: used, face: 0 }, true);
    expect(shown.oracleId).toBe("o-Anneau");
    expect(ids(ring, all, [shown])).toEqual([
      ["a", 0],
      ["b", 0],
      ["d", 0],
    ]);
  });

  it("gardent leur face, et une création à deux faces se pose entière", () => {
    const pair = card(["Jour", "Nuit"]);
    const back = made("e", "Nuit refaite", { of: { oracleId: "o-Jour", face: 1 } });
    expect(ids(pair, [back], [])).toEqual([["e", 1]]);
    const mixed = applyRemade(pair, { creation: back, face: 1 }, true);
    expect(mixed.faces.map(({ originalUrl }) => originalUrl)).toEqual(["Jour.png", "perso:e/0"]);
    const both = made("f", "Jour", { faces: 2 });
    const whole = applyRemade(mixed, { creation: both, face: 0 }, true);
    expect(whole.faces.map(({ originalUrl }) => originalUrl)).toEqual(["perso:f/0", "perso:f/1"]);
    expect(whole.back).toBeUndefined();
    const front = applyRemade(pair, { creation: both, face: 0 }, false);
    expect(front.faces.map(({ originalUrl }) => originalUrl)).toEqual(["perso:f/0", "Nuit.png"]);
  });
});
