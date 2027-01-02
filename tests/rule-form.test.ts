import { describe, expect, it } from "vitest";
import {
  addRow,
  asForm,
  asType,
  formOf,
  type RuleForm,
  readMana,
  readRules,
  renumbered,
  writeMana,
  writeRules,
} from "../src/domain/rule-form.ts";
import { EMPTY_SCENE } from "../src/domain/scene.ts";

const TEXTS: [RuleForm, string][] = [
  [
    "walker",
    "Vol\n+1 : Piochez une carte.\n−3 : Détruisez une créature.\n0 : Gagnez 1 point de vie.",
  ],
  ["saga", "(Rappel.)\nI, II — Piochez une carte.\nIII — Gagnez 3 points de vie.\nVol"],
  ["class", "(Rappel.)\nVol\n{3}{W} : Niveau 2\nPiochez une carte.\n{4}{W} : Niveau 3\nFin."],
  ["levels", "Montée de niveau {1}{R}\nNIVEAU 1-5\n6/6\nNIVEAU 6+\n6/6\nVol"],
  ["adventure", "Vol\nChapardage {1}{U} — Éphémère : aventure\nRenvoyez une cible."],
];

describe("131 : les champs propres à chaque type", () => {
  it.each(TEXTS)("E1 : %s se lit et se récrit sans rien changer", (form, rules) => {
    expect(writeRules(form, readRules(form, rules), false)).toBe(rules);
  });

  it("E2 : une carte neuve reçoit un exemple, reconnu comme tel, dans les deux langues", () => {
    for (const isEnglish of [false, true])
      for (const [type, form] of [
        ["creatures", "levels"],
        ["creatures", "saga"],
        ["creatures", "adventure"],
        ["enchantments", "saga"],
        ["enchantments", "class"],
        ["planeswalkers", "walker"],
      ] as const) {
        const made = asForm(EMPTY_SCENE, "plain", form, type, isEnglish);
        expect(formOf(made, type), `${type} ${form}`).toBe(form);
        // Et retour : plus aucun coût, ni chapitre, ni niveau.
        const back = asForm(made, form, "plain", type, isEnglish);
        expect(back.layout).toBe("framed");
        expect(formOf(back, "artifacts")).toBe("plain");
        expect([back.rules, back.typeText]).toEqual(["", ""]);
      }
  });

  it("E3 : changer de type garde les textes, et change ce qui va avec", () => {
    const card = { ...EMPTY_SCENE, rules: "Piochez deux cartes.", stats: "3/3" };
    const walker = asType(card, "creatures", "planeswalkers", false);
    expect(walker.stats).toBe("3");
    expect(walker.rules.split("\n")[0]).toBe("+1 : Piochez deux cartes.");
    const battle = asType(EMPTY_SCENE, "creatures", "battles", false);
    expect(battle).toMatchObject({
      layout: "battle",
      stats: "4",
      typeText: "Bataille : siège",
    });
    expect(asType(card, "creatures", "enchantments", false).stats).toBe("");
    expect(asType(battle, "battles", "creatures", false).layout).toBe("framed");
    expect(asType(EMPTY_SCENE, "creatures", "lands", false).color).toBe("land");
    expect(asType(card, "creatures", "tokens", false)).toMatchObject({
      layout: "token",
      rules: card.rules,
    });
  });

  it("E4 : ajouter et ranger des chapitres les renumérote", () => {
    const rows = addRow("saga", readRules("saga", "I — Un.\nII — Deux.").rows, "Trois.");
    expect(rows.map(({ head }) => head)).toEqual(["I", "II", "III"]);
    expect(renumbered("saga", rows.toReversed()).map(({ head, text }) => head + text)).toEqual([
      "ITrois.",
      "IIDeux.",
      "IIIUn.",
    ]);
    const bands = addRow("levels", readRules("levels", "NIVEAU 1-3\n3/3\nNIVEAU 4+\n5/5").rows, "");
    expect(bands.map(({ head }) => head)).toEqual(["1-3", "4", "5+"]);
  });

  it("E5 : le mana d'un terrain s'écrit et se relit", () => {
    const rules = writeMana("Arrive engagé.", { colors: ["G", "U"], isAny: false }, false);
    expect(rules).toBe("{T} : Ajoutez {G} ou {U}.\nArrive engagé.");
    expect(readMana(rules)).toEqual({ colors: ["G", "U"], isAny: false });
    const any = writeMana(rules, { colors: [], isAny: true }, true);
    expect(any).toBe("{T}: Add one mana of any color.\nArrive engagé.");
    expect(readMana(any)).toEqual({ colors: [], isAny: true });
    expect(writeMana(any, { colors: [], isAny: false }, true)).toBe("Arrive engagé.");
  });
});
