import { describe, expect, it } from "vitest";
import { CARD_GROUPS, cardGroup } from "../src/domain/card-type.ts";

describe("cardGroup", () => {
  it("E4 : l'ordre des groupes est fixe, de créatures à autres cartes", () => {
    expect(CARD_GROUPS).toEqual([
      "creatures",
      "planeswalkers",
      "battles",
      "instants",
      "sorceries",
      "artifacts",
      "enchantments",
      "lands",
      "kindred",
      "planes",
      "phenomena",
      "schemes",
      "conspiracies",
      "dungeons",
      "vanguards",
      "tokens",
      "other",
    ]);
    expect(CARD_GROUPS).toHaveLength(17);
  });

  it("E5 : chaque type simple donne son groupe", () => {
    expect(cardGroup("Creature — Human Wizard")).toBe("creatures");
    expect(cardGroup("Planeswalker — Jace")).toBe("planeswalkers");
    expect(cardGroup("Battle — Siege")).toBe("battles");
    expect(cardGroup("Instant")).toBe("instants");
    expect(cardGroup("Sorcery — Arcane")).toBe("sorceries");
    expect(cardGroup("Artifact")).toBe("artifacts");
    expect(cardGroup("Enchantment — Aura")).toBe("enchantments");
    expect(cardGroup("Land — Forest")).toBe("lands");
    expect(cardGroup("Plane")).toBe("planes");
    expect(cardGroup("Phenomenon")).toBe("phenomena");
    expect(cardGroup("Scheme")).toBe("schemes");
    expect(cardGroup("Conspiracy")).toBe("conspiracies");
    expect(cardGroup("Dungeon")).toBe("dungeons");
    expect(cardGroup("Vanguard")).toBe("vanguards");
  });

  it("E5 : planeswalker d'abord, puis créature, puis le premier type reconnu", () => {
    expect(cardGroup("Artifact Creature — Vehicle")).toBe("creatures");
    expect(cardGroup("Land Creature — Avatar")).toBe("creatures");
    expect(cardGroup("Artifact — Vehicle")).toBe("artifacts");
    expect(cardGroup("Creature Planeswalker — Test")).toBe("planeswalkers");
    expect(cardGroup("Enchantment Creature — Avatar")).toBe("creatures");
  });

  it("un jeton reste un jeton, quels que soient ses autres types", () => {
    expect(cardGroup("Token Creature — Soldier")).toBe("tokens");
    expect(cardGroup("Token Artifact — Treasure")).toBe("tokens");
    expect(cardGroup("Emblem — Jace")).toBe("tokens");
  });

  it("E5 : Kindred ne compte que seul", () => {
    expect(cardGroup("Kindred")).toBe("kindred");
    expect(cardGroup("Kindred Instant — Test")).toBe("instants");
    expect(cardGroup("Kindred Creature — Test")).toBe("creatures");
  });

  it("E8 : type inconnu ou absent donne autres cartes", () => {
    expect(cardGroup(undefined)).toBe("other");
    expect(cardGroup("")).toBe("other");
    expect(cardGroup("Tribal — Goblin")).toBe("other");
  });
});
