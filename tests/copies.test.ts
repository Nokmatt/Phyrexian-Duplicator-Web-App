import { describe, expect, it } from "vitest";
import type { Card } from "../src/domain/card.ts";
import {
  type CopyChoices,
  cardOfCopy,
  chooseCopyCard,
  printRuns,
  resizeCopies,
} from "../src/domain/copies.ts";

const card = (id: string): Card => ({
  id,
  name: "Forest",
  set: "abc",
  number: id,
  lang: "fr",
  faces: [],
});
const [a, b, c] = [card("a"), card("b"), card("c")];
const line: CopyChoices = { card: a };
const ids = (entry: CopyChoices, quantity: number) =>
  Array.from({ length: quantity }, (_, copy) => cardOfCopy(entry, copy)?.id);

describe("un visuel par exemplaire", () => {
  it("E1 : sans choix particulier, chaque exemplaire suit la ligne", () => {
    expect(ids(line, 3)).toEqual(["a", "a", "a"]);
    expect(ids({ card: null }, 1)).toEqual([undefined]);
  });

  it("E1 : quatre exemplaires, un visuel gardé une seule fois", () => {
    const entry = chooseCopyCard(chooseCopyCard(line, 3, b), 1, b);
    expect(ids(entry, 4)).toEqual(["a", "b", "a", "b"]);
    expect(entry).toEqual({ card: a, alternates: [b], copyChoices: [0, 1, 0, 1] });
    expect(line).toEqual({ card: a });
  });

  it("E1 : le même visuel rend le même objet", () => {
    const entry = chooseCopyCard(line, 0, b);
    expect(chooseCopyCard(entry, 0, card("b"))).toBe(entry);
    expect(chooseCopyCard(line, 5, a)).toBe(line);
  });

  it("limite : un visuel inutilisé disparaît et les numéros sont corrigés", () => {
    const entry = chooseCopyCard(chooseCopyCard(line, 0, b), 1, c);
    expect(chooseCopyCard(entry, 0, a)).toEqual({ card: a, alternates: [c], copyChoices: [0, 1] });
    const none = chooseCopyCard(chooseCopyCard(entry, 0, a), 1, a);
    expect(Object.keys(none)).toEqual(["card"]);
  });

  it("E2 : réduire puis augmenter, les nouveaux exemplaires suivent la ligne", () => {
    const entry = chooseCopyCard(chooseCopyCard(line, 0, b), 3, c);
    const reduced = resizeCopies(entry, 2);
    expect(reduced).toEqual({ card: a, alternates: [b], copyChoices: [1] });
    expect(ids(resizeCopies(reduced, 4), 4)).toEqual(["b", "a", "a", "a"]);
  });

  it("E2 : passer à 0 garde les choix", () => {
    const entry = chooseCopyCard(line, 1, b);
    expect(resizeCopies(entry, 0)).toBe(entry);
  });

  it("E4 : le PDF suit chaque exemplaire, dans l'ordre", () => {
    const entry = chooseCopyCard(chooseCopyCard(line, 1, b), 2, b);
    const runs = printRuns(entry, 5).map((run) => [run.card.id, run.quantity]);
    expect(runs).toEqual([
      ["a", 1],
      ["b", 2],
      ["a", 2],
    ]);
    expect(printRuns(line, 4)).toEqual([{ card: a, quantity: 4 }]);
    expect(printRuns(line, 0)).toEqual([]);
    expect(printRuns({ card: null }, 3)).toEqual([]);
  });
});
