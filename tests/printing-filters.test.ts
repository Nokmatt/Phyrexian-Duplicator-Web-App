import { expect, test } from "vitest";
import {
  countFilters,
  filterPrintings,
  NO_FILTERS,
  type Printing,
} from "../src/domain/printing.ts";

function printing(id: string, changes: Partial<Printing> & { lang?: string; set?: string } = {}) {
  const { lang = "en", set = "cmm", ...rest } = changes;
  return {
    card: { id, name: "Sol Ring", set, number: "1", lang, faces: [] },
    source: "scryfall",
    setName: "Commander Masters",
    releasedAt: "",
    fullArt: false,
    foil: false,
    highRes: true,
    ...rest,
  } satisfies Printing;
}

const list = [
  printing("fr", { lang: "fr" }),
  printing("art", { set: "sld", setName: "Secret Lair Drop", fullArt: true }),
  printing("foil", { set: "mh3", setName: "Époque Moderne", foil: true }),
  printing("floue", { set: "2ed", setName: "Unlimited Edition", highRes: false }),
  printing("g-art", { set: "SLD", setName: "Secret Lair", source: "gatherer", highRes: undefined }),
  printing("g-fr", { lang: "fr", set: "9ED", source: "gatherer", highRes: undefined }),
];
const ids = (filters: Partial<typeof NO_FILTERS>) =>
  filterPrintings(list, { ...NO_FILTERS, ...filters }).map(({ card }) => card.id);

test("E1 : chaque filtre seul", () => {
  expect(ids({ source: "gatherer" })).toEqual(["g-art", "g-fr"]);
  expect(ids({ source: "scryfall" })).toEqual(["fr", "art", "foil", "floue"]);
  expect(ids({ lang: "fr" })).toEqual(["fr", "g-fr"]);
  expect(ids({ lang: "en" })).toEqual(["art", "foil", "floue", "g-art"]);
  expect(ids({ foil: true })).toEqual(["foil"]);
  expect(ids({ set: "secret" })).toEqual(["art", "g-art"]);
});

test("E2 : les filtres se combinent", () => {
  expect(ids({ source: "gatherer", lang: "fr" })).toEqual(["g-fr"]);
  expect(ids({ fullArt: true, source: "gatherer", set: "sld" })).toEqual(["g-art"]);
  expect(ids({ foil: true, lang: "fr" })).toEqual([]);
  expect(countFilters({ ...NO_FILTERS, lang: "fr", foil: true, set: "  " })).toBe(2);
});

test("E8 : Gatherer reprend la pleine illustration du même tirage chez Scryfall", () => {
  expect(ids({ fullArt: true })).toEqual(["art", "g-art"]);
  const alone = [printing("seule", { source: "gatherer", highRes: undefined })];
  expect(filterPrintings(alone, { ...NO_FILTERS, fullArt: true })).toEqual([]);
});

test("E8 : « Image nette » ne cache que les images signalées floues par Scryfall", () => {
  expect(ids({ highRes: true })).toEqual(["fr", "art", "foil", "g-art", "g-fr"]);
});

test("limite : aucun filtre rend tout, l'extension ignore casse, accents et espaces", () => {
  expect(ids({})).toHaveLength(list.length);
  expect(ids({ set: " EPOQUE " })).toEqual(["foil"]);
  expect(ids({ set: "époque" })).toEqual(["foil"]);
  expect(ids({ set: "MH3" })).toEqual(["foil"]);
  expect(ids({ set: "9ed" })).toEqual(["g-fr"]);
});
