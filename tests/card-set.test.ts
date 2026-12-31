import { describe, expect, it } from "vitest";
import { listSets, searchSets } from "../src/domain/card-set.ts";
import type { Printing } from "../src/domain/printing.ts";

const printing = (set: string, setName: string, number: string): Printing => ({
  card: { id: `${set}${number}`, name: "Sol Ring", set, number, lang: "en", faces: [] },
  source: "scryfall",
  setName,
  releasedAt: "",
  fullArt: false,
  foil: false,
  highRes: true,
});
const sets = listSets([
  printing("ltr", "The Lord of the Rings", "246"),
  printing("cmm", "Commander Masters", "396"),
  printing("CMM", "", "396"),
  printing("cmm", "Commander Masters", "703"),
  printing("mh3", "Époque Moderne", "24"),
  printing("9ed", "", "310"),
]);
const search = (query: string) => searchSets(sets, query).map(({ code }) => code);

describe("liste des extensions d'une carte", () => {
  it("réunit les sources, sans doublon, par ordre alphabétique", () => {
    expect(sets).toEqual([
      { code: "9ED", name: "", numbers: ["310"] },
      { code: "CMM", name: "Commander Masters", numbers: ["396", "703"] },
      { code: "MH3", name: "Époque Moderne", numbers: ["24"] },
      { code: "LTR", name: "The Lord of the Rings", numbers: ["246"] },
    ]);
  });

  it("cherche par code, par nom même partiel, et par numéro", () => {
    expect(search("LTR")).toEqual(["LTR"]);
    expect(search("lt")).toEqual(["LTR"]);
    expect(search("rings")).toEqual(["LTR"]);
    expect(search(" EPOQUE ")).toEqual(["MH3"]);
    expect(search("703")).toEqual(["CMM"]);
    expect(search("#24")).toEqual(["MH3", "LTR"]);
    expect(search("")).toHaveLength(4);
    expect(search("xyz")).toEqual([]);
  });

  it("met le code avant le nom et le numéro", () => {
    const close = [
      { code: "ABC", name: "Le 9ed du nom", numbers: ["1"] },
      { code: "9ED", name: "Neuvième", numbers: ["2"] },
    ];
    expect(searchSets(close, "9ed").map(({ code }) => code)).toEqual(["9ED", "ABC"]);
  });
});
