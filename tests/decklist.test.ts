import { describe, expect, it } from "vitest";

import { misreadLine, parseDecklist } from "../src/domain/decklist.ts";

describe("parseDecklist", () => {
  it("normal: 5 entries with various quantity forms and section change", () => {
    const text = `4 Sol Ring\n4x Sol Ring\nSol Ring\nCommander:\n1 Delver of Secrets // Insectile Aberration\n2x Island`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toHaveLength(0);
    expect(entries).toHaveLength(5);
    expect(entries[0]).toEqual({ line: 1, quantity: 4, name: "Sol Ring", section: "main" });
    expect(entries[1]).toEqual({ line: 2, quantity: 4, name: "Sol Ring", section: "main" });
    expect(entries[2]).toEqual({ line: 3, quantity: 1, name: "Sol Ring", section: "main" });
    expect(entries[3]).toEqual({
      line: 5,
      quantity: 1,
      name: "Delver of Secrets // Insectile Aberration",
      section: "commander",
    });
    expect(entries[4]).toEqual({ line: 6, quantity: 2, name: "Island", section: "commander" });
  });

  it("quantity limits", () => {
    const text = `0 Sol Ring\n1 Sol Ring\n500 Sol Ring\n501 Sol Ring`;
    const { entries, problems } = parseDecklist(text);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toEqual({ line: 1, quantity: 0, name: "Sol Ring", section: "main" });
    expect(entries[1]).toEqual({ line: 2, quantity: 1, name: "Sol Ring", section: "main" });
    expect(entries[2]).toEqual({ line: 3, quantity: 500, name: "Sol Ring", section: "main" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ line: 4, reason: "quantity" });
  });

  it("missing name after quantity", () => {
    const text = `4x`;
    const { entries, problems } = parseDecklist(text);
    expect(entries).toHaveLength(0);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ line: 1, reason: "name" });
  });

  it("empty text gives empty arrays", () => {
    const { entries, problems } = parseDecklist("");
    expect(entries).toEqual([]);
    expect(problems).toEqual([]);
  });

  it("removes CMM tags and handles BOM and NBSP", () => {
    const bom = "\uFEFF";
    const nbsp = "\u00A0";
    const text = `${bom}4 Sol Ring${nbsp}\n4x Sol Ring (CMM) 123 *F*\n\n// comment`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toHaveLength(0);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.name).toBe("Sol Ring");
    expect(entries[1]?.name).toBe("Sol Ring");
  });

  // New tests for comprehensive coverage

  it("section keywords with various casings and optional colon", () => {
    const text = `Commander\nmain:\nSideboard:\nRéserve:\n`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toHaveLength(0);
    expect(entries).toHaveLength(0);
  });

  it("section keywords with different forms and case, and entries after", () => {
    const text = `Commander:\n1 Alpha\nMain:\n2 Beta\nSideboard:\n3 Gamma\nRéserve:\n4 Delta`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toHaveLength(0);
    expect(entries).toHaveLength(4);
    expect(entries[0]).toEqual({ line: 2, quantity: 1, name: "Alpha", section: "commander" });
    expect(entries[1]).toEqual({ line: 4, quantity: 2, name: "Beta", section: "main" });
    expect(entries[2]).toEqual({ line: 6, quantity: 3, name: "Gamma", section: "sideboard" });
    expect(entries[3]).toEqual({ line: 8, quantity: 4, name: "Delta", section: "sideboard" });
  });

  it("ignores lines starting with # and comments, handles CRLF", () => {
    const text = `# This is a comment\r\n// another comment\r\n1 Card A\r\n2 Card B`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toHaveLength(0);
    expect(entries).toHaveLength(2);
    expect(entries[0]?.line).toBe(3);
    expect(entries[1]?.line).toBe(4);
  });

  it("removes suffix without *F* and preserves name with //", () => {
    const text = `1 Sol Ring (ABC) 45\n1 Sol Ring (XYZ) 67 *F*\n1 Sol Ring`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toHaveLength(0);
    expect(entries).toHaveLength(3);
    expect(entries[0]?.name).toBe("Sol Ring");
    expect(entries[1]?.name).toBe("Sol Ring");
    expect(entries[2]?.name).toBe("Sol Ring");
  });

  it("negative quantity results in quantity problem", () => {
    const text = `-1 Sol Ring`;
    const { entries, problems } = parseDecklist(text);
    expect(entries).toHaveLength(0);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.reason).toBe("quantity");
  });

  it("duplicate entries preserved and order kept", () => {
    const text = `1 Card X\n2 Card Y\n1 Card X`;
    const { entries } = parseDecklist(text);
    expect(entries).toHaveLength(3);
    expect(entries[0]?.name).toBe("Card X");
    expect(entries[1]?.name).toBe("Card Y");
    expect(entries[2]?.name).toBe("Card X");
    expect(entries[0]?.line).toBe(1);
    expect(entries[1]?.line).toBe(2);
    expect(entries[2]?.line).toBe(3);
  });

  it("section keywords Commandant and Deck change section appropriately", () => {
    const text = `Commandant:\n1 Alpha\nDECK:\n2 Beta\nSideboard:\n3 Gamma\nRéserve:\n4 Delta`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toHaveLength(0);
    expect(entries).toHaveLength(4);
    expect(entries[0]).toEqual({ line: 2, quantity: 1, name: "Alpha", section: "commander" });
    expect(entries[1]).toEqual({ line: 4, quantity: 2, name: "Beta", section: "main" });
    expect(entries[2]).toEqual({ line: 6, quantity: 3, name: "Gamma", section: "sideboard" });
    expect(entries[3]).toEqual({ line: 8, quantity: 4, name: "Delta", section: "sideboard" });
  });

  it.each([
    ["COMMANDER", "commander"],
    ["COMMANDANT", "commander"],
    ["deck", "main"],
    ["MAIN", "main"],
    ["sideboard", "sideboard"],
    ["RÉSERVE", "sideboard"],
  ] as const)("section keyword %s without colon applies to the next card", (keyword, section) => {
    // La ligne précédente place toujours la liste dans une autre section.
    const other = section === "main" ? "Sideboard" : "Main";
    const { entries, problems } = parseDecklist(`${other}\n${keyword}\n1 Alpha`);
    expect(problems).toEqual([]);
    expect(entries).toEqual([{ line: 3, quantity: 1, name: "Alpha", section }]);
  });

  it("normal: Moxfield list of 6 lines keeps names, editions and sections", () => {
    const text = `// Commander\n1 Atraxa, Praetor's Gladiator (CMM) 123 *F*\nDeck:\n4 Sol Ring (C21) C21-263\n1 Island (PLST) 196a\n1 Mox Diamond (SLD) 1★\n1 Delver of Secrets // Insectile Aberration\nSideboard:\n1 Counterspell (CMM) 123`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toEqual([]);
    expect(entries).toEqual([
      {
        line: 2,
        quantity: 1,
        name: "Atraxa, Praetor's Gladiator",
        section: "commander",
        set: "cmm",
        number: "123",
      },
      { line: 4, quantity: 4, name: "Sol Ring", section: "main", set: "c21", number: "C21-263" },
      { line: 5, quantity: 1, name: "Island", section: "main", set: "plst", number: "196a" },
      { line: 6, quantity: 1, name: "Mox Diamond", section: "main", set: "sld", number: "1★" },
      { line: 7, quantity: 1, name: "Delver of Secrets // Insectile Aberration", section: "main" },
      {
        line: 9,
        quantity: 1,
        name: "Counterspell",
        section: "sideboard",
        set: "cmm",
        number: "123",
      },
    ]);
  });

  it("normal: Archidekt list of 6 lines keeps names, editions and sections", () => {
    const text = `Commander (1)\n1 Atraxa (CMM) 123 [Commander{top}]\nMainboard:\n1 Sol Ring (CMM) 123 [Ramp]\n2 Island (CMM) 123 ^Have,#37d67a^\n1 1996 World Champion\nMaybeboard:\n1 Counterspell (CMM) 123 *E*\nTokens:\n1 Servo (CMM) 123`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toEqual([]);
    expect(entries).toEqual([
      { line: 2, quantity: 1, name: "Atraxa", section: "commander", set: "cmm", number: "123" },
      { line: 4, quantity: 1, name: "Sol Ring", section: "main", set: "cmm", number: "123" },
      { line: 5, quantity: 2, name: "Island", section: "main", set: "cmm", number: "123" },
      { line: 6, quantity: 1, name: "1996 World Champion", section: "main" },
      {
        line: 8,
        quantity: 1,
        name: "Counterspell",
        section: "maybeboard",
        set: "cmm",
        number: "123",
      },
      { line: 10, quantity: 1, name: "Servo", section: "tokens", set: "cmm", number: "123" },
    ]);
  });

  it("edition in brackets without number gives only set", () => {
    const { entries, problems } = parseDecklist("1 Sol Ring [CMM]");
    expect(problems).toEqual([]);
    expect(entries).toEqual([
      { line: 1, quantity: 1, name: "Sol Ring", section: "main", set: "cmm" },
    ]);
  });

  it("removes all marks: *Foil*, *Etched*, *F*, *E* and categories", () => {
    const text = `1 A (CMM) 123 *Foil*\n1 B (CMM) 123 *Etched*\n1 C (CMM) 123 [Ramp]\n1 D (CMM) 123 *F*`;
    const { entries, problems } = parseDecklist(text);
    expect(problems).toEqual([]);
    expect(entries.map((e) => e.name)).toEqual(["A", "B", "C", "D"]);
    expect(entries.every((e) => e.set === "cmm" && e.number === "123")).toBe(true);
  });

  it.each([
    ["// Commander", "commander"],
    ["[Sideboard]", "sideboard"],
    ["[Sideboard]:", "sideboard"],
    ["//[Sideboard]", "sideboard"],
    ["//[Sideboard]:", "sideboard"],
    ["[Deck (60)]:", "main"],
    ["Maybeboard (2)", "maybeboard"],
    ["Compagnons:", "companion"],
    ["Réserves", "sideboard"],
    ["Jetons:", "tokens"],
    ["Deck (60)", "main"],
    ["Commandants:", "commander"],
  ] as const)("section form %s changes section", (header, section) => {
    const { entries, problems } = parseDecklist(`${header}\n1 Alpha`);
    expect(problems).toEqual([]);
    expect(entries).toEqual([{ line: 2, quantity: 1, name: "Alpha", section }]);
  });

  it("// note stays a comment and does not change section", () => {
    const { entries, problems } = parseDecklist("// une note\n1 Alpha");
    expect(problems).toEqual([]);
    expect(entries).toEqual([{ line: 2, quantity: 1, name: "Alpha", section: "main" }]);
  });

  it("names starting with a number or a plus stay whole", () => {
    const { entries, problems } = parseDecklist(
      "+2 Mace\n1996 World Champion\n1 Borrowing 100,000 Arrows",
    );
    expect(problems).toEqual([]);
    expect(entries.map((e) => [e.quantity, e.name])).toEqual([
      [1, "+2 Mace"],
      [1, "1996 World Champion"],
      [1, "Borrowing 100,000 Arrows"],
    ]);
  });

  it.each([
    ["4", "name"],
    ["0", "name"],
    ["501", "quantity"],
  ] as const)("bare quantity %s alone is a %s problem, not a crash", (bad, reason) => {
    const { entries, problems } = parseDecklist(bad);
    expect(entries).toEqual([]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ line: 1, reason });
  });

  it("bare quantities do not stop the other lines", () => {
    const { entries, problems } = parseDecklist("4\n1 Island\n501\n2 Forest");
    expect(entries).toEqual([
      { line: 2, quantity: 1, name: "Island", section: "main" },
      { line: 4, quantity: 2, name: "Forest", section: "main" },
    ]);
    expect(problems).toEqual([
      { line: 1, text: "4", reason: "name" },
      { line: 3, text: "501", reason: "quantity" },
    ]);
  });

  it.each(["-3 Zut", "1.5 Island", "501 Island"])("rejects %s as a quantity problem", (bad) => {
    const { entries, problems } = parseDecklist(bad);
    expect(entries).toEqual([]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ line: 1, reason: "quantity" });
  });

  it.each(["2 X Island", "2 x Island"])("E1: %s donne 2 Island", (input) => {
    expect(parseDecklist(input).entries).toEqual([
      { line: 1, quantity: 2, name: "Island", section: "main" },
    ]);
  });

  it("E2: l'en-tête Arena About / Name est ignoré", () => {
    const { entries, problems } = parseDecklist(
      "About\nName Quantity Set Number\n1 Island\n2 Forest",
    );
    expect(entries).toEqual([
      { line: 3, quantity: 1, name: "Island", section: "main" },
      { line: 4, quantity: 2, name: "Forest", section: "main" },
    ]);
    expect(problems).toEqual([]);
  });

  it.each([
    ["1 A (CMM) 123†", "A", "cmm", "123"],
    ["1 A (CMM) 123Φ", "A", "cmm", "123"],
    ["1 A [CMM] 123", "A", "cmm", "123"],
    ["1 A (cmm)", "A", "cmm", undefined],
    ["1 A (Foil)", "A", undefined, undefined],
  ] as const)("E3: %s sépare édition et numéro du nom", (input, name, set, number) => {
    const { entries } = parseDecklist(input);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ quantity: 1, name });
    if (set === undefined) expect(entries[0]?.set).toBeUndefined();
    else expect(entries[0]?.set).toBe(set);
    expect(entries[0]?.number).toBe(number);
  });

  it("E3: SB: 1 Duress va dans la réserve", () => {
    expect(parseDecklist("SB: 1 Duress").entries).toEqual([
      { line: 1, quantity: 1, name: "Duress", section: "sideboard" },
    ]);
  });

  it("E3: SB: sans quantité donne une carte de la réserve, sans garder « SB: » dans le nom", () => {
    expect(parseDecklist("SB: Duress").entries).toEqual([
      { line: 1, quantity: 1, name: "Duress", section: "sideboard" },
    ]);
  });

  it("E3: une parenthèse qui n'est pas un code d'édition reste dans le nom", () => {
    expect(parseDecklist("1 Hazmat Suit (Used)").entries).toEqual([
      { line: 1, quantity: 1, name: "Hazmat Suit (Used)", section: "main" },
    ]);
  });

  it("E4: ligne de 500 acceptée, 501 refusée avec la limite", () => {
    const ok = parseDecklist(`1 ${"A".repeat(498)}`);
    expect(ok.problems).toEqual([]);
    const bad = parseDecklist(`1 ${"A".repeat(499)}`);
    expect(bad.entries).toEqual([]);
    expect(bad.problems).toHaveLength(1);
    expect(bad.problems[0]).toMatchObject({ line: 1, reason: "limitLine" });
  });

  it("E4: texte de plus de 1 000 000 caractères refusé avec la limite", () => {
    const { entries, problems } = parseDecklist(" ".repeat(1_000_001));
    expect(entries).toEqual([]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ line: 1, reason: "limitText" });
  });

  it("E4: 100 000 espaces sont traités en moins de 0,1 s", () => {
    const started = performance.now();
    const { entries, problems } = parseDecklist(" ".repeat(100_000));
    expect(performance.now() - started).toBeLessThan(100);
    expect(entries).toEqual([]);
    expect(problems).toEqual([]);
  });

  it.each([
    ["1 Funeral Room/Awakening Hall", "Funeral Room/Awakening Hall", undefined, undefined],
    ["1 Fire // Ice", "Fire // Ice", undefined, undefined],
    ["1 Fire/Ice (MH2) 290", "Fire/Ice", "mh2", "290"],
  ] as const)("A5: %s garde le nom entier", (input, name, set, number) => {
    const { entries, problems } = parseDecklist(input);
    expect(problems).toEqual([]);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.quantity).toBe(1);
    expect(entries[0]?.section).toBe("main");
    expect(entries[0]?.name).toBe(name);
    expect(entries[0]?.set).toBe(set);
    expect(entries[0]?.number).toBe(number);
  });
});

describe("87 : une ligne mal écrite s'explique", () => {
  it.each([
    ["https://archidekt.com/decks/1", "link"],
    ["Sol Ring 1 Opt", "several"],
    ["Opt, 2 Island", "several"],
    ["Sol Ring ; 1x Opt", "several"],
    ["Carte Absente", null],
    ["Carte 3", null],
  ])("%s", (name, reason) => expect(misreadLine(name)).toBe(reason));
});
