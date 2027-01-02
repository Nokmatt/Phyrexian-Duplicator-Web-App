import { describe, expect, it } from "vitest";
import { arrange, manaValue, searchDeck } from "../src/domain/arrange.ts";
import type { Card } from "../src/domain/card.ts";
import { cardGroup } from "../src/domain/card-type.ts";

const card = (name: string, typeLine: string, ...costs: (string | undefined)[]): Card => ({
  id: name,
  name,
  set: "cmm",
  number: "1",
  lang: "fr",
  typeLine,
  faces: [
    {
      name,
      previewUrl: "",
      originalUrl: "",
      parts: costs.map((manaCost) => ({ name, ...(manaCost === undefined ? {} : { manaCost }) })),
    },
  ],
});
const entry = (written: string, found: Card) => ({ line: { name: written }, card: found });

describe("chercher et trier (38b)", () => {
  it("E11 : le nom anglais ou écrit, sans casse ni accents", () => {
    const forest = entry("Forêt", card("Forest", "Basic Land — Forest", ""));
    for (const query of ["foret", "FORÊT", " fore", "est", ""])
      expect(searchDeck([forest], query)).toEqual([forest]);
    expect(searchDeck([forest], "island")).toEqual([]);
    const urza = entry("Urza's Saga", card("Urza's Saga", "Enchantment Land", ""));
    expect(searchDeck([urza], "urza’s")).toEqual([urza]);
  });

  it("129 E1 : le nom français, sans tiret, ou avec une faute, même écrit en anglais dans la liste", () => {
    const thrower = entry("Rage Thrower", {
      ...card("Rage Thrower", "Creature", "{5}{R}"),
      printedNames: ["Lance-rage"],
    });
    const bolt = entry("Foudre", card("Lightning Bolt", "Instant", "{R}"));
    const deck = [thrower, bolt];
    for (const query of [
      "Lance-rage",
      "lance rage",
      "lancerage",
      "lanse-rage",
      "lnace rage",
      "rage trower",
      "lance-r",
    ])
      expect(searchDeck(deck, query), query).toEqual([thrower]);
    for (const query of ["foudre", "foudr", "fuodre", "lightnin bolt", "ligthning"])
      expect(searchDeck(deck, query), query).toEqual([bolt]);
    for (const query of ["zone", "bague", "éclair"])
      expect(searchDeck(deck, query), query).toEqual([]);
  });

  it("E12 : la valeur de mana de chaque sorte de coût", () => {
    expect(manaValue(card("a", "Creature", "{3}{B}{B}"))).toBe(5);
    expect(manaValue(card("a", "Sorcery", "{X}{X}{R}"))).toBe(1);
    expect(manaValue(card("a", "Creature", "{2/W}{W/U}{G/P}{C}"))).toBe(5);
    expect(manaValue(card("a", "Artifact", "{15}"))).toBe(15);
    expect(manaValue(card("a", "Land", ""))).toBe(0);
    expect(manaValue(card("a", "Artifact", undefined))).toBeUndefined();
    // Carte scindée et salle : les deux moitiés. Aventure : la créature seule.
    expect(manaValue(card("a", "Instant", "{1}{R}", "{1}{U}"))).toBe(4);
    expect(manaValue(card("a", "Enchantment — Room", "{2}{W}", "{4}{W}"))).toBe(8);
    expect(manaValue(card("a", "Creature — Giant", "{2}{R}", "{1}{R}"))).toBe(3);
  });

  it("E12 : liste, nom, type et coût ; à égalité, l'ordre de la liste reste", () => {
    const entries = [
      entry("z", card("Zombie", "Creature", "{2}")),
      entry("?", card("Mystery", "Artifact", undefined)),
      entry("o", card("Opt", "Instant", "{U}")),
      entry("a", card("Ape", "Creature", "{2}")),
    ];
    const names = (order: Parameters<typeof arrange>[1]) =>
      arrange(entries, order, (item) => cardGroup(item.card?.typeLine)).map((block) => [
        block.group,
        ...block.entries.map((item) => item.card?.name),
      ]);
    expect(names("list")).toEqual([[null, "Zombie", "Mystery", "Opt", "Ape"]]);
    expect(names("name")).toEqual([[null, "Ape", "Mystery", "Opt", "Zombie"]]);
    expect(names("mana")).toEqual([[null, "Opt", "Zombie", "Ape", "Mystery"]]);
    expect(names("type")).toEqual([
      ["creatures", "Zombie", "Ape"],
      ["instants", "Opt"],
      ["artifacts", "Mystery"],
    ]);
  });
});
