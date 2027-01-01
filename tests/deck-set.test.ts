import { describe, expect, it } from "vitest";
import type { Card } from "../src/domain/card.ts";
import {
  availableSets,
  type DeckSetEntry,
  pickSetPrinting,
  planDeckSet,
  planRandom,
  restoreVisuals,
  saveVisuals,
} from "../src/domain/deck-set.ts";
import type { Printing } from "../src/domain/printing.ts";

const card = (id: string, lang = "en", set = "abc", number = "1"): Card => ({
  id,
  name: id,
  set,
  number,
  lang,
  faces: [],
});
const printing = (
  value: Card,
  source: Printing["source"] = "scryfall",
  highRes?: boolean,
): Printing => ({
  card: value,
  source,
  highRes,
  setName: `Set ${value.set.toUpperCase()}`,
  releasedAt: "",
  fullArt: false,
  foil: false,
});
type Extra = Partial<Omit<DeckSetEntry, "line">> & Partial<Omit<DeckSetEntry["line"], "line">>;
const entry = (line: number, value: Card | null, extra: Extra = {}): DeckSetEntry => {
  const { quantity = 1, section = "main", set, ...rest } = extra;
  return { line: { line, quantity, section, ...(set ? { set } : {}) }, card: value, ...rest };
};
const old = (id: string) => card(id, "en", "zzz");
const keep = { keepChosen: true, manualLines: new Set<number>() };
const replace = { ...keep, keepChosen: false };

describe("E3 : le visuel pris dans l'extension", () => {
  it("prend le français, puis l'anglais, et rien hors de l'extension", () => {
    const both = [printing(card("en")), printing(card("fr", "fr"), "gatherer")];
    expect(pickSetPrinting(both, "ABC")?.id).toBe("fr");
    expect(pickSetPrinting([printing(card("en"), "gatherer")], "abc")?.id).toBe("en");
    expect(pickSetPrinting(both, "XYZ")).toBeUndefined();
  });

  it("à langue égale : Scryfall net, puis Gatherer, puis Scryfall flou", () => {
    const blurry = printing(card("blurry", "fr"), "scryfall", false);
    const gatherer = printing(card("gatherer", "fr"), "gatherer");
    const sharp = printing(card("sharp", "fr"), "scryfall", true);
    expect(pickSetPrinting([blurry, gatherer, sharp], "abc")?.id).toBe("sharp");
    expect(pickSetPrinting([blurry, gatherer], "abc")?.id).toBe("gatherer");
    expect(pickSetPrinting([blurry], "abc")?.id).toBe("blurry");
  });

  it("à qualité égale, préfère le plus petit numéro aux variantes", () => {
    const variants = [
      printing(card("b", "en", "abc", "301")),
      printing(card("a", "en", "abc", "9")),
    ];
    expect(pickSetPrinting(variants, "abc")?.id).toBe("a");
  });

  it("ne change que les cartes présentes dans l'extension", () => {
    const plan = planDeckSet(
      [entry(1, old("a")), entry(2, old("b")), entry(3, old("c"))],
      ({ line }) => (line.line < 3 ? [printing(card(`new${line.line}`))] : []),
      "abc",
      keep,
    );
    expect(plan.changes.map(({ line, card: { id } }) => [line, id])).toEqual([
      [1, "new1"],
      [2, "new2"],
    ]);
    expect(plan).toMatchObject({ unchanged: 1, chosen: 0 });
  });
});

describe("E4 : les choix de la personne", () => {
  const known = () => [printing(card("new"))];
  const chosen = [
    entry(1, old("a")),
    entry(2, old("b"), { set: "zzz" }),
    entry(3, old("c"), { quantity: 2, alternates: [old("d")], copyChoices: [0, 1] }),
  ];
  const manualLines = new Set([1]);

  it("sont gardés et comptés : galerie, édition écrite, exemplaires différents", () => {
    const plan = planDeckSet(chosen, known, "abc", { keepChosen: true, manualLines });
    expect(plan).toEqual({ changes: [], unchanged: 3, chosen: 3 });
  });

  it("changent aussi quand la personne ne les garde pas", () => {
    const plan = planDeckSet(chosen, known, "abc", { keepChosen: false, manualLines });
    expect(plan.changes).toHaveLength(3);
    expect(plan).toMatchObject({ unchanged: 0, chosen: 3 });
  });

  it("les éditions d'un deck importé d'un site n'en sont pas, un visuel de la galerie si", () => {
    const imported = [1, 2, 3].map((line) => entry(line, old(`${line}`), { set: "zzz" }));
    const plan = planDeckSet([...imported, entry(4, old("d"))], known, "abc", {
      keepChosen: true,
      manualLines,
    });
    expect(plan.changes.map(({ line }) => line)).toEqual([2, 3, 4]);
    expect(plan).toMatchObject({ unchanged: 1, chosen: 1 });
  });

  it("ne comptent pas quand le visuel est déjà le bon", () => {
    const plan = planDeckSet([entry(1, card("new"))], known, "abc", {
      keepChosen: false,
      manualLines,
    });
    expect(plan).toEqual({ changes: [], unchanged: 1, chosen: 0 });
  });
});

it("E6 : les jetons et les cartes introuvables restent à part, une carte à 0 change", () => {
  const plan = planDeckSet(
    [
      entry(1, old("jeton"), { section: "tokens" }),
      entry(2, null),
      entry(3, old("a"), { quantity: 0 }),
    ],
    () => [printing(card("new"))],
    "abc",
    replace,
  );
  expect(plan.changes.map(({ line }) => line)).toEqual([3]);
  expect(plan.unchanged).toBe(0);
});

it("E2 : les extensions du deck, la plus fournie d'abord, une carte comptée une fois", () => {
  const known: Record<number, Printing[]> = {
    1: [
      printing(card("a", "en", "def")),
      printing(card("b", "fr", "abc", "7")),
      printing(card("c", "fr", "ABC", "8"), "gatherer"),
    ],
    2: [printing(card("d", "en", "abc", "9"))],
    3: [printing(card("e", "en", "tok"))],
  };
  const sets = availableSets(
    [entry(1, old("x")), entry(2, old("y")), entry(3, old("z"), { section: "tokens" })],
    ({ line }) => known[line.line] ?? [],
  );
  expect(sets).toEqual([
    { code: "ABC", name: "Set ABC", numbers: ["7", "8", "9"], count: 2 },
    { code: "DEF", name: "Set DEF", numbers: ["1"], count: 1 },
  ]);
});

it("E5 : revenir remet chaque exemplaire, avec la quantité et la face d'aujourd'hui", () => {
  const before = [
    entry(1, old("a"), { quantity: 3, alternates: [old("b")], copyChoices: [0, 1, 1] }),
    entry(2, old("c")),
  ];
  const saved = saveVisuals(before, [1]);
  const after = [
    entry(1, { ...card("new"), typeLine: "Instant" }, { quantity: 2, onlyFace: 1 }),
    entry(2, card("other")),
  ];
  const [first, second] = restoreVisuals(after, saved);
  expect(first).toMatchObject({ card: { id: "a", typeLine: "Instant" }, onlyFace: 1 });
  expect(first?.copyChoices).toEqual([0, 1]);
  expect(first?.alternates?.map(({ id }) => id)).toEqual(["b"]);
  expect(second).toBe(after[1]);
});

describe("86 : un visuel au hasard pour tout le deck", () => {
  const all = [
    printing(card("fr1", "fr")),
    printing(card("fr2", "fr"), "gatherer"),
    printing(card("flou", "fr"), "scryfall", false),
    printing(card("en")),
  ];
  const cardsOf = (each: DeckSetEntry, options: Parameters<typeof planRandom>[2] = keep) =>
    planRandom([each], () => all, options)[0]
      ?.cards.map(({ id }) => id)
      .sort();

  it("prend des visuels français et nets, tous différents tant qu'il en reste", () => {
    expect(cardsOf(entry(1, old("x"), { quantity: 2 }))).toEqual(["fr1", "fr2"]);
    expect(cardsOf(entry(1, card("fr1", "fr")))).toEqual(["fr2"]);
    expect(cardsOf(entry(1, old("x"), { section: "tokens" }))).toBeUndefined();
  });

  it("garde un choix, sauf demande contraire ou tirage précédent", () => {
    const two = entry(1, old("x"), { quantity: 2, alternates: [old("y")], copyChoices: [0, 1] });
    expect(cardsOf(two)).toBeUndefined();
    expect(cardsOf(two, replace)).toEqual(["fr1", "fr2"]);
    const again = { ...keep, drawn: new Set([1]) };
    expect(cardsOf(two, again)).toEqual(["fr1", "fr2"]);
    expect(cardsOf(two, { ...again, manualLines: new Set([1]) })).toBeUndefined();
  });
});
