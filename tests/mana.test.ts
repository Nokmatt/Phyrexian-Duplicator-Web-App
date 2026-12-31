import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseManaCost } from "../src/domain/mana.ts";
import { manaEn } from "../src/i18n/mana.en.ts";
import { manaFr } from "../src/i18n/mana.fr.ts";
import { readMana } from "../src/i18n/mana.ts";

const codes = (cost: string) => parseManaCost(cost)?.map(({ code }) => code);

describe("coût de mana", () => {
  it("garde l'ordre imprimé et les répétitions", () => {
    expect(codes("{3}{B}{B}")).toEqual(["3", "B", "B"]);
    expect(parseManaCost("{W/U}{G/U/P}")).toEqual([
      { code: "W/U", file: "WU.svg" },
      { code: "G/U/P", file: "GUP.svg" },
    ]);
  });

  it("distingue l'absence de coût et le coût zéro", () => {
    expect(parseManaCost("")).toEqual([]);
    expect(parseManaCost("{0}")).toEqual([{ code: "0", file: "0.svg" }]);
  });

  it("refuse un coût mal écrit", () => {
    for (const cost of ["3BB", "{b}", "{1}{R} // {1}{U}", "{}", "{<b>}"]) {
      expect(parseManaCost(cost), cost).toBeNull();
    }
  });

  it("un symbole sans dessin garde son écriture", () => {
    expect(parseManaCost("{99}")).toEqual([{ code: "99", file: null }]);
  });

  it("chaque dessin du dossier est connu", () => {
    const files = readdirSync("public/mana");
    expect(files).toHaveLength(59);
    for (const file of files) {
      expect(parseManaCost(`{${file.replace(".svg", "")}}`)?.[0]?.file).toBe(file);
    }
  });

  it("se lit à voix haute en français et en anglais", () => {
    const all = ["3", "B", "W/U", "G/P", "1"];
    expect(readMana(all, manaFr)).toBe(
      "3 génériques, noir, blanc ou bleu, vert ou 2 points de vie, 1 générique",
    );
    expect(readMana(all, manaEn)).toBe(
      "3 generic, black, white or blue, green or 2 life, 1 generic",
    );
  });
});
