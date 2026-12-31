import { describe, expect, it } from "vitest";
import type { SourceResult, SourceSearch } from "../src/adapters/all-printings.ts";
import {
  type CardSearch,
  createPrintingsQueue,
  deckProgress,
  NO_SEARCH,
  printingsKey,
} from "../src/app/printings-queue.ts";
import type { Card } from "../src/domain/card.ts";
import type { Printing } from "../src/domain/printing.ts";
import type { ImageSource } from "../src/domain/source.ts";

const card = (name: string, lang = "en"): Card => ({
  id: `id-${name}`,
  oracleId: name,
  name,
  set: "cmm",
  number: "1",
  lang,
  faces: [],
});
const printing = (source: ImageSource, id: string): Printing => ({
  card: { ...card(id), id },
  source,
  setName: "Test",
  releasedAt: "2023-01-01",
  fullArt: false,
  foil: false,
  highRes: true,
});

/** Deux sources dont chaque réponse est donnée à la main. */
function sources() {
  let state = NO_SEARCH;
  const asked: Record<"scryfall" | "gatherer", string[]> = { scryfall: [], gatherer: [] };
  const open: Partial<
    Record<
      ImageSource,
      {
        step: Parameters<SourceSearch>[1]["onStep"];
        end: (r: SourceResult) => void;
        fail: () => void;
      }
    >
  > = {};
  const search =
    (source: "scryfall" | "gatherer"): SourceSearch =>
    (wanted, { onStep }) => {
      asked[source].push(wanted.name);
      return new Promise((end, reject) => {
        open[source] = { step: onStep, end, fail: () => reject(new Error("panne")) };
      });
    };
  const queue = createPrintingsQueue({
    search: {
      scryfall: search("scryfall"),
      gatherer: search("gatherer"),
      wizards: async () => ({ outcome: "unknown", printings: [] }),
    },
    onChange: (next) => {
      state = next;
    },
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return {
    queue,
    asked,
    open,
    state: () => state,
    progress: () => deckProgress(state),
    of: (name: string) => state.cards[printingsKey(card(name))] as CardSearch,
    async answer(source: "scryfall" | "gatherer", outcome: SourceResult["outcome"] = "done") {
      const name = asked[source].at(-1) ?? "";
      open[source]?.end({
        outcome,
        printings: outcome === "done" ? [printing(source, `${source}-${name}`)] : [],
      });
      await settle();
    },
    async fail(source: "scryfall" | "gatherer") {
      open[source]?.fail();
      await settle();
    },
  };
}

describe("file de recherche des éditions", () => {
  it("E2+E10: les deux sources avancent en parallèle, une carte à la fois dans chacune", async () => {
    const t = sources();
    const read: string[] = [];
    t.queue.startDeck([card("A"), card("B"), card("C")], (done) => read.push(done.card.name));
    expect(t.asked).toEqual({ scryfall: ["A"], gatherer: ["A"] });
    await t.answer("scryfall");
    await t.answer("scryfall");
    // Scryfall en est à la carte 3 pendant que Gatherer lit encore la première.
    expect(t.asked).toEqual({ scryfall: ["A", "B", "C"], gatherer: ["A"] });
    expect(read).toEqual([]);
    for (const _ of "ABC") await t.answer("gatherer");
    expect(read).toEqual(["A", "B"]);
    await t.answer("scryfall");
    expect(read).toEqual(["A", "B", "C"]);
    expect(t.of("B").printings.map(({ source }) => source)).toEqual(["scryfall", "gatherer"]);
    expect(t.progress()).toMatchObject({ total: 3, done: 3, value: 1 });
  });

  it("E12: une carte écrite deux fois n'est cherchée qu'une fois", async () => {
    const t = sources();
    t.queue.startDeck([card("A"), card("A"), card("B")]);
    await t.answer("scryfall");
    await t.answer("scryfall");
    expect(t.asked.scryfall).toEqual(["A", "B"]);
    expect(t.progress().total).toBe(2);
  });

  it("les cartes sans image française passent d'abord", async () => {
    const t = sources();
    t.queue.startDeck([card("A", "fr"), card("B"), card("C", "fr"), card("D")]);
    for (const _ of "ABCD") await t.answer("scryfall");
    expect(t.asked.scryfall).toEqual(["B", "D", "A", "C"]);
  });

  it("E4: la carte de la galerie passe devant, sans recherche en double", async () => {
    const t = sources();
    t.queue.startDeck([card("A"), card("B"), card("C")]);
    t.queue.request(card("C"));
    t.queue.request(card("A"));
    for (const _ of "ABC") await t.answer("scryfall");
    expect(t.asked.scryfall).toEqual(["A", "C", "B"]);
    t.queue.request(card("C"));
    expect(t.asked.scryfall).toHaveLength(3);
  });

  it("E8: une panne n'arrête pas le reste, « Réessayer » ne relance que la moitié en panne", async () => {
    const t = sources();
    t.queue.startDeck([card("A"), card("B")]);
    t.open.gatherer?.step({ printings: [printing("gatherer", "partielle")], progress: 0.5 });
    await t.fail("gatherer");
    await t.answer("gatherer", "unknown");
    await t.answer("scryfall");
    await t.answer("scryfall");
    expect(t.progress()).toMatchObject({ done: 2, failed: { scryfall: 0, gatherer: 1 } });
    // Les visuels reçus avant la panne restent proposés.
    expect(t.of("A").printings).toHaveLength(2);
    t.queue.retryDeck();
    expect(t.asked).toEqual({ scryfall: ["A", "B"], gatherer: ["A", "B", "A"] });
    await t.answer("gatherer");
    expect(t.of("A").printings).toHaveLength(2);
    expect(t.progress().failed.gatherer).toBe(0);
  });

  it("E9: un nouveau deck arrête l'ancien, garde ses cartes lues et repart aussitôt", async () => {
    const t = sources();
    const old: string[] = [];
    t.queue.startDeck([card("A"), card("B")], (done) => old.push(done.card.name));
    await t.answer("scryfall");
    await t.answer("gatherer");
    const late = t.open.scryfall;
    const read: string[] = [];
    t.queue.startDeck([card("A"), card("C"), card("B")], (done) => read.push(done.card.name));
    expect(read).toEqual(["A"]);
    expect(t.asked.scryfall).toEqual(["A", "B", "C"]);
    // Une réponse de l'ancienne recherche, en retard, ne compte plus.
    late?.step({ printings: [printing("scryfall", "tard")] });
    late?.end({ outcome: "done", printings: [printing("scryfall", "tard")] });
    await t.answer("scryfall");
    expect(t.asked.scryfall).toEqual(["A", "B", "C", "B"]);
    expect(t.of("B").printings).toEqual([]);
    expect(t.progress().total).toBe(3);
    expect(old).toEqual(["A"]);
  });

  it("E9: après un arrêt, rien ne continue, puis la galerie peut reprendre", async () => {
    const t = sources();
    t.queue.startDeck([card("A"), card("B")]);
    t.queue.stop();
    await t.answer("scryfall");
    expect(t.asked.scryfall).toEqual(["A"]);
    expect(t.progress().total).toBe(0);
    t.queue.request(card("B"));
    expect(t.asked).toEqual({ scryfall: ["A", "B"], gatherer: ["A", "B"] });
  });

  it("E7+E11: l'avancement compte les pages, et l'aide absente se sait", async () => {
    const t = sources();
    t.queue.startDeck([card("A"), card("B")]);
    expect(t.progress().value).toBe(0);
    t.open.scryfall?.step({ printings: [], progress: 0.5 });
    expect(t.progress()).toMatchObject({ value: 0.125, noAide: false });
    expect(t.progress().current?.card.name).toBe("A");
    await t.answer("gatherer", "no-aide");
    expect(t.progress()).toMatchObject({ value: 0.375, noAide: true });
  });
});
