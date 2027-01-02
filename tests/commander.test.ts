import { describe, expect, it } from "vitest";
import { commanderChoices, markCommanders, withCommanders } from "../src/domain/commander.ts";
import { type DeckLine, parseDecklist } from "../src/domain/decklist.ts";
import { commanderName, matchesList, pdfFileName, summarizeDeck } from "../src/domain/project.ts";

const commanders = (text: string) =>
  parseDecklist(text)
    .entries.filter(({ section }) => section === "commander")
    .map(({ name }) => name);
const entriesOf = (text: string) =>
  parseDecklist(text).entries.map((line) => ({ line, card: null, fallback: false }));

describe("113 E1: le commandant écrit dans la liste", () => {
  it.each([
    ["//commander\n1 Krenko\n1 Sol Ring\n1 Skullclamp\n25 Mountain", ["Krenko"]],
    ["1 Sol Ring\n//Commander\n1 Krenko\n1 Skullclamp\n25 Mountain", ["Krenko"]],
    ["//commander 1 Krenko\n1 Sol Ring", ["Krenko"]],
    ["1 Sol Ring\n//commander Krenko\n1 Skullclamp", ["Krenko"]],
    ["// Commander: Krenko\n1 Sol Ring", ["Krenko"]],
    ["//commandant 1x Krenko (DOM) 12 *F*\n1 Sol Ring", ["Krenko"]],
    ["Commander\n1 Tymna\n1 Thrasios\n\n1 Sol Ring\n1 Skullclamp", ["Tymna", "Thrasios"]],
    ["Commander\n1 Tymna\n1 Thrasios\n\nDeck\n1 Sol Ring\n1 Skullclamp", ["Tymna", "Thrasios"]],
    ["1 Krenko (CMM) 1 [Commander{top},Goblins]\n1 Sol Ring [Ramp]", ["Krenko"]],
    ["// Commander deck de Bob\n1 Sol Ring", []],
  ])("%j", (text, expected) => {
    expect(commanders(text)).toEqual(expected);
    expect(parseDecklist(text).problems).toEqual([]);
  });

  it("le reste de la liste est dans le deck", () => {
    const { entries } = parseDecklist(
      "//commander\n1 Krenko\n1 Sol Ring\n1 Skullclamp\nSB: 1 Duress",
    );
    expect(entries.map(({ section }) => section)).toEqual([
      "commander",
      "main",
      "main",
      "sideboard",
    ]);
  });
});

describe("113 E3: le choix s'écrit dans la liste", () => {
  it("change, puis retire le commandant sans déplacer de ligne", () => {
    const text = "Commander\r\n1 Krenko\r\n\r\nDeck\r\n1 Sol Ring\r\n1 Purphoros (THS) 135";
    const second = markCommanders(text, [6]);
    expect(second).toBe(
      "Deck\r\n1 Krenko\r\n\r\nDeck\r\n1 Sol Ring\r\n//commander 1 Purphoros (THS) 135",
    );
    expect(commanders(second)).toEqual(["Purphoros"]);
    expect(commanders(markCommanders(second, []))).toEqual([]);
    expect(commanders(markCommanders("1 Krenko [Commander{top},Goblins]\n1 Sol Ring", []))).toEqual(
      [],
    );
  });

  it("garde les cartes d'accord avec la liste, même changée depuis", () => {
    const text = "1 Sol Ring\n1 Krenko\nSideboard\n1 Duress";
    const deck = withCommanders({ text, entries: entriesOf(text) }, [2, 4]);
    expect(commanders(deck.text)).toEqual(["Krenko", "Duress"]);
    expect(matchesList(deck.text, deck.entries)).toBe(true);
    // Sans commandant, la carte de la réserve y retourne.
    expect(withCommanders(deck, []).entries[2]?.line.section).toBe("sideboard");

    const changed = withCommanders({ text: `1 Island\n${text}`, entries: entriesOf(text) }, [2]);
    expect(commanders(changed.text)).toEqual(["Krenko"]);
    expect(changed.entries.map(({ line }: { line: DeckLine }) => line.section)).toEqual([
      "main",
      "commander",
      "sideboard",
    ]);
  });
});

it("113 E2: les créatures légendaires d'abord, sans les jetons", () => {
  const entry = (line: number, name: string, typeLine: string, section = "main") => ({
    line: { line, name, section: section as DeckLine["section"] },
    card: { name, typeLine },
  });
  const names = commanderChoices([
    entry(1, "Sol Ring", "Artifact"),
    entry(2, "Krenko", "Legendary Creature — Goblin Warrior"),
    entry(3, "Goblin", "Token Creature — Goblin", "tokens"),
    entry(4, "Arbor Elf", "Creature — Elf Druid"),
  ]).map(({ line }) => line.name);
  expect(names).toEqual(["Krenko", "Arbor Elf", "Sol Ring"]);
});

it("113 E5, E6: le PDF porte son nom, et l'aperçu commence par lui", () => {
  const text = markCommanders("1 Sol Ring\n1 Krenko, Mob Boss", [2]);
  expect(pdfFileName(text)).toBe("Krenko, Mob Boss.pdf");
  const entries = entriesOf(text).map((entry) => ({
    ...entry,
    card: {
      id: entry.line.name,
      name: entry.line.name,
      set: "",
      number: "",
      lang: "en",
      faces: [{ name: "", previewUrl: entry.line.name, originalUrl: "" }],
    },
  }));
  expect(summarizeDeck({ text, entries }).covers).toEqual(["Krenko, Mob Boss", "Sol Ring"]);
});

it("122 E2 : le nom proposé est le vrai nom, pas celui d'une édition spéciale", () => {
  const text = "//commander 1 Bartz Klauser (FCA) 19\n1 Sol Ring";
  const entries = [
    { line: { name: "Sol Ring" }, card: { name: "Sol Ring" } },
    { line: { name: "Bartz Klauser" }, card: { name: "Winota, Joiner of Forces" } },
  ];
  expect(commanderName(text, entries)).toBe("Winota, Joiner of Forces");
  expect(pdfFileName(text, null, entries)).toBe("Winota, Joiner of Forces.pdf");
  expect(commanderName(text, [])).toBe("Bartz Klauser");
});
