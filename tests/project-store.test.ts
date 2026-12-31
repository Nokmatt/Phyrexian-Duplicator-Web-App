import { describe, expect, it } from "vitest";
import {
  createProjectStore,
  parseExportText,
  parseStoredPointer,
  parseStoredSnapshot,
  type SaveInput,
  serializeExport,
} from "../src/adapters/project-store.ts";
import type { Card } from "../src/domain/card.ts";
import { chooseCopyCard } from "../src/domain/copies.ts";
import type { DeckLine } from "../src/domain/decklist.ts";
import {
  chooseCard,
  isSameDeck,
  nextRevision,
  PROJECT_VERSION,
  prunedRevisionIds,
  reuseCards,
  revisionId,
} from "../src/domain/project.ts";

type StoreData = Map<string, unknown>;

function fakeDatabase() {
  const data: { revisions: StoreData; projects: StoreData } = {
    revisions: new Map(),
    projects: new Map(),
  };
  const stores = (name: string): StoreData =>
    name === "revisions" ? data.revisions : data.projects;
  let failPutWith: unknown = null;
  const db = {
    get: async (store: string, key: string) => stores(store).get(key),
    transaction: (_stores: string[], _mode: string) => {
      let aborted = false;
      const tx = {
        objectStore: (name: string) => ({
          get: async (key: string) => stores(name).get(key),
          put: async (value: Record<string, unknown>) => {
            if (failPutWith) throw failPutWith;
            const key = (value.id as string | undefined) ?? (value.projectId as string);
            stores(name).set(key, value);
          },
          delete: async (key: string) => {
            stores(name).delete(key);
          },
          getAll: async () => [...stores(name).values()],
        }),
        done: Promise.resolve(),
        abort: () => {
          aborted = true;
        },
      };
      void aborted;
      return tx;
    },
  };
  return {
    open: async () => db as never,
    setFailPutWith: (error: unknown) => {
      failPutWith = error;
    },
    data,
  };
}

const snapshotInput: SaveInput = {
  version: PROJECT_VERSION,
  savedAt: "2026-12-30T12:00:00.000Z",
  text: "2 Sol Ring",
  status: "ready" as const,
  entries: [
    {
      line: { line: 1, quantity: 2, name: "Sol Ring", section: "main" as const },
      card: null,
      fallback: false,
    },
  ],
  problems: [],
};

describe("project-store", () => {
  it("E1: save puis load redonne le même état", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    const saved = await store.save(snapshotInput);
    expect(saved).toEqual({ ok: true, revision: 1 });
    const loaded = await store.load();
    expect(loaded.kind).toBe("ok");
    if (loaded.kind === "ok") {
      expect(loaded.snapshot.text).toBe("2 Sol Ring");
      expect(loaded.snapshot.entries).toHaveLength(1);
      expect(loaded.snapshot.revision).toBe(1);
    }
  });

  it("E2: deux changements rapides, le dernier gagne et seules deux révisions restent", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    const started = performance.now();
    await store.save({ ...snapshotInput, text: "1 Sol Ring" });
    await store.save({ ...snapshotInput, text: "2 Sol Ring" });
    await store.save({ ...snapshotInput, text: "3 Sol Ring" });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(fake.data.revisions.size).toBe(2);
    const loaded = await store.load();
    expect(loaded.kind === "ok" && loaded.snapshot.text).toBe("3 Sol Ring");
    expect(loaded.kind === "ok" && loaded.snapshot.revision).toBe(3);
  });

  it("E3: une écriture en retard (base dépassée) ne remplace pas la plus récente", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    await store.save(snapshotInput);
    await store.save({ ...snapshotInput, text: "2 Sol Ring" });
    const stale = await store.save({ ...snapshotInput, text: "1 Sol Ring", baseRevision: 1 });
    expect(stale).toEqual({ ok: false, reason: "stale" });
    const loaded = await store.load();
    expect(loaded.kind === "ok" && loaded.snapshot.text).toBe("2 Sol Ring");
  });

  it("une remise à zéro efface toutes les révisions, même illisibles, sans être rejetée", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    await store.save(snapshotInput);
    await store.save(snapshotInput);
    fake.data.revisions.set("illisible", { id: "illisible", revision: 1, snapshot: "?" });
    const empty: SaveInput = { ...snapshotInput, text: "", status: "idle", entries: [] };
    expect(await store.save({ ...empty, baseRevision: 0 }, { forget: true })).toEqual({
      ok: true,
      revision: 3,
    });
    expect(fake.data.revisions.size).toBe(1);
    const loaded = await store.load();
    expect(loaded.kind === "ok" && loaded.snapshot).toMatchObject({ text: "", entries: [] });
  });

  it("E5: quota atteint → save signale quota, load reste vide", async () => {
    const fake = fakeDatabase();
    fake.setFailPutWith(new DOMException("quota", "QuotaExceededError"));
    const store = createProjectStore({ open: fake.open });
    const result = await store.save(snapshotInput);
    expect(result).toEqual({ ok: false, reason: "quota" });
    expect((await store.load()).kind).toBe("empty");
  });

  it("E5: stockage refusé → save unavailable, load unavailable", async () => {
    const store = createProjectStore({
      open: async () => {
        throw new Error("refusé");
      },
    });
    expect(await store.save(snapshotInput)).toEqual({ ok: false, reason: "unavailable" });
    expect(await store.load()).toEqual({ kind: "unavailable" });
  });

  it("E5: pointeur abîmé → load corrupt gardé, save suivant ne réutilise pas un numéro existant", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    await store.save(snapshotInput);
    await store.save({ ...snapshotInput, text: "2 Sol Ring" });
    const corruptPointer = { projectId: "current", revision: "abîmé", updatedAt: "x" };
    fake.data.projects.set("current", corruptPointer);
    expect(await store.load()).toEqual({ kind: "corrupt" });
    expect(fake.data.projects.get("current")).toBe(corruptPointer);
    expect(fake.data.revisions.size).toBe(2);
    const saved = await store.save({ ...snapshotInput, text: "9 Sol Ring" });
    expect(saved).toEqual({ ok: true, revision: 3 });
    expect([...fake.data.revisions.keys()].sort()).toEqual([
      revisionId("current", 2),
      revisionId("current", 3),
    ]);
    const loaded = await store.load();
    expect(loaded.kind === "ok" && loaded.snapshot.text).toBe("9 Sol Ring");
    expect(loaded.kind === "ok" && loaded.snapshot.revision).toBe(3);
  });

  it("E5: donnée abîmée → load corrupt, jamais effacée", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    await store.save(snapshotInput);
    fake.data.revisions.set(revisionId("current", 1), {
      id: revisionId("current", 1),
      projectId: "current",
      revision: 1,
      snapshot: { version: 999, text: "abîmé" },
    });
    expect(await store.load()).toEqual({ kind: "corrupt" });
    expect(fake.data.revisions.size).toBe(1);
  });
});

describe("project-store, essais réels", () => {
  it("une révision abîmée reste conservée après plusieurs enregistrements", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    await store.save(snapshotInput);
    const broken = {
      id: revisionId("current", 1),
      projectId: "current",
      revision: 1,
      snapshot: { version: 999, text: "abîmé" },
    };
    fake.data.revisions.set(broken.id, broken);
    for (const text of ["1 A", "1 B", "1 C"]) await store.save({ ...snapshotInput, text });

    expect(fake.data.revisions.get(broken.id)).toBe(broken);
    expect(fake.data.revisions.size).toBe(3);
  });

  it("un onglet ouvert à vide n'écrase pas le deck enregistré entre-temps par un autre", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    expect(await store.save({ ...snapshotInput, baseRevision: 0 })).toEqual({
      ok: true,
      revision: 1,
    });
    const late = await store.save({ ...snapshotInput, text: "1 Island", baseRevision: 0 });
    expect(late).toEqual({ ok: false, reason: "stale" });
  });
});

describe("validation Valibot", () => {
  it("rejette version 2 et forme incomplète", () => {
    expect(parseStoredSnapshot({ ...snapshotInput, version: 2, revision: 1 }).ok).toBe(false);
    expect(parseStoredSnapshot({ version: 1 }).ok).toBe(false);
    expect(parseStoredSnapshot({ ...snapshotInput, revision: 1 }).ok).toBe(true);
  });

  it("A6: un snapshot ancien sans printChoices est lisible et prend les valeurs de départ", () => {
    const parsed = parseStoredSnapshot({ ...snapshotInput, revision: 1 });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.printChoices).toEqual({
        sideboard: false,
        maybeboard: false,
        tokens: false,
      });
    }
    const withToken = parseStoredSnapshot({
      ...snapshotInput,
      revision: 1,
      entries: [
        {
          line: { line: 1, quantity: 1, name: "Jeton", section: "tokens" as const },
          card: null,
          fallback: false,
        },
      ],
    });
    expect(withToken.ok).toBe(true);
    if (withToken.ok) expect(withToken.value.printChoices?.tokens).toBe(true);
    expect(
      parseStoredSnapshot({
        ...snapshotInput,
        revision: 1,
        printChoices: { sideboard: true, maybeboard: false, tokens: true },
      }).ok,
    ).toBe(true);
    expect(
      parseStoredSnapshot({
        ...snapshotInput,
        revision: 1,
        printChoices: { sideboard: "oui" },
      }).ok,
    ).toBe(false);
  });
  it("oracleId est gardé, et un ancien deck sans oracleId s'ouvre", () => {
    const card = {
      id: "id-Sol Ring",
      oracleId: "oracle-1",
      name: "Sol Ring",
      set: "cmm",
      number: "396",
      lang: "en",
      faces: [
        {
          name: "Sol Ring",
          previewUrl: "https://cards.scryfall.io/normal/x.jpg",
          originalUrl: "https://cards.scryfall.io/png/x.png",
        },
      ],
    };
    const withOracle = parseStoredSnapshot({
      ...snapshotInput,
      revision: 1,
      entries: [
        {
          line: { line: 1, quantity: 1, name: "Sol Ring", section: "main" as const },
          card,
          fallback: false,
        },
      ],
    });
    expect(withOracle.ok).toBe(true);
    if (withOracle.ok) expect(withOracle.value.entries[0]?.card?.oracleId).toBe("oracle-1");
    const { oracleId: _ignored, ...oldCard } = card;
    const old = parseStoredSnapshot({
      ...snapshotInput,
      revision: 1,
      entries: [
        {
          line: { line: 1, quantity: 1, name: "Sol Ring", section: "main" as const },
          card: oldCard,
          fallback: false,
        },
      ],
    });
    expect(old.ok).toBe(true);
    if (old.ok) expect(old.value.entries[0]?.card?.oracleId).toBeUndefined();
  });

  it("rejette un pointeur sans révision valide", () => {
    expect(parseStoredPointer({ projectId: "current", revision: -1, updatedAt: "x" }).ok).toBe(
      false,
    );
    expect(parseStoredPointer({ projectId: "current", revision: 3, updatedAt: "x" }).ok).toBe(true);
  });
});

describe("domain/project, chooseCard", () => {
  const card = (id: string, set = "cmm") => ({
    id,
    name: "Sol Ring",
    set,
    number: "396",
    lang: "fr",
    faces: [],
  });
  const entries = () => [
    {
      line: { line: 1, quantity: 2, name: "Sol Ring", section: "main" as const },
      card: card("ancienne"),
      fallback: true,
      lastNonZero: 2,
    },
    {
      line: { line: 2, quantity: 1, name: "Island", section: "sideboard" as const },
      card: null,
      fallback: false,
    },
  ];

  it("plan 1 : chooseCard change la carte et garde la quantité et la section", () => {
    const before = entries();
    const chosen = card("nouvelle", "abc");
    const after = chooseCard(before, 1, chosen);
    expect(after).not.toBe(before);
    expect(after[0]).toMatchObject({
      line: { line: 1, quantity: 2, name: "Sol Ring", section: "main" },
      card: chosen,
      fallback: false,
      lastNonZero: 2,
    });
    expect(after[1]).toBe(before[1]);
  });

  it("ticket 38 : une édition sans type garde le type déjà connu", () => {
    const [first, ...others] = entries();
    if (!first) throw new Error("entrée absente");
    const before = [{ ...first, card: { ...card("ancienne"), typeLine: "Artifact" } }, ...others];
    expect(chooseCard(before, 1, card("nouvelle"))[0]?.card).toMatchObject({
      id: "nouvelle",
      typeLine: "Artifact",
    });
    const typed = { ...card("nouvelle"), typeLine: "Creature" };
    expect(chooseCard(before, 1, typed)[0]?.card).toEqual(typed);
  });

  it("plan 2 : la même carte ou une ligne inconnue rend la même liste", () => {
    const before = entries();
    expect(chooseCard(before, 1, card("ancienne"))).toBe(before);
    expect(chooseCard(before, 1, { ...card("ancienne"), name: "Autre nom" })).toBe(before);
    expect(chooseCard(before, 99, card("autre"))).toBe(before);
  });
});

describe("domain/project", () => {
  it("numérotation croissante et élagage à deux révisions", () => {
    expect(nextRevision(undefined)).toBe(1);
    expect(nextRevision(4)).toBe(5);
    const records = [1, 2, 3].map((revision) => ({
      id: revisionId("current", revision),
      projectId: "current",
      revision,
      snapshot: { revision } as never,
    }));
    expect(prunedRevisionIds(records)).toEqual([revisionId("current", 1)]);
  });
});

describe("E6: images Gatherer", () => {
  const gathererUrl = `https://gatherer-static.wizards.com/Cards/medium/${"a".repeat(64)}.png`;
  const input = (url: string): SaveInput => ({
    ...snapshotInput,
    entries: [
      {
        line: { line: 1, quantity: 1, name: "Sol Ring", section: "main" as const },
        card: {
          id: "gatherer:ed-1",
          oracleId: "oracle-1",
          name: "Sol Ring",
          set: "cmm",
          number: "396",
          lang: "fr",
          faces: [{ name: "Sol Ring", previewUrl: url, originalUrl: url }],
        },
        fallback: false,
      },
    ],
  });
  it("E6: un deck avec une image de Gatherer s'enregistre, s'exporte et se rouvre", async () => {
    const fake = fakeDatabase();
    const store = createProjectStore({ open: fake.open });
    expect(await store.save(input(gathererUrl))).toEqual({ ok: true, revision: 1 });
    const loaded = await store.load();
    expect(loaded.kind).toBe("ok");
    if (loaded.kind === "ok") {
      expect(loaded.snapshot.entries[0]?.card?.faces[0]?.previewUrl).toBe(gathererUrl);
      const exported = parseExportText(
        serializeExport({
          id: "deck-1",
          name: "Deck",
          savedAt: "2026-12-30T12:00:00.000Z",
          snapshot: loaded.snapshot as never,
        }),
      );
      expect(exported.kind).toBe("ok");
    }
    expect(parseStoredSnapshot({ ...input(gathererUrl), revision: 1 }).ok).toBe(true);
  });
  it("E6: une autre origine est toujours refusée", () => {
    expect(
      parseStoredSnapshot({ ...input("https://exemple.org/medium/x.png"), revision: 1 }).ok,
    ).toBe(false);
    const exported = parseExportText(
      serializeExport({
        id: "deck-1",
        name: "Deck",
        savedAt: "2026-12-30T12:00:00.000Z",
        snapshot: { ...input("https://exemple.org/medium/x.png"), revision: 1 } as never,
      }),
    );
    expect(exported.kind).toBe("invalid");
  });
});

describe("ticket 30 : un visuel par exemplaire, enregistré", () => {
  const card = (id: string) => ({
    id,
    name: "Forest",
    set: "abc",
    number: id,
    lang: "fr",
    faces: [],
  });
  const line = { line: 1, quantity: 3, name: "Forest", section: "main" as const };
  const plain = { line, card: card("a"), fallback: false };
  const mixed = chooseCopyCard(plain, 1, card("b"));
  const deck = (entry: typeof plain) => ({
    version: PROJECT_VERSION,
    savedAt: "2026-12-31T12:00:00.000Z",
    text: "3 Forest",
    status: "ready" as const,
    entries: [entry],
    problems: [],
    printChoices: { sideboard: false, maybeboard: false, tokens: false },
  });

  it("E5 : enregistrer, puis exporter et importer, garde les choix", () => {
    const stored = parseStoredSnapshot(structuredClone({ ...deck(mixed), revision: 1 }));
    expect(stored).toEqual({ ok: true, value: { ...deck(mixed), revision: 1 } });
    const text = serializeExport({
      id: "1",
      name: "Forêts",
      savedAt: deck(mixed).savedAt,
      snapshot: deck(mixed),
    });
    expect(parseExportText(text)).toMatchObject({ kind: "ok", snapshot: deck(mixed) });
  });

  it("Image floue E1 : l'information est gardée dans un deck enregistré", () => {
    const blurry = { ...plain, card: { ...card("a"), lowRes: true as const } };
    const text = serializeExport({
      id: "1",
      name: "Forêts",
      savedAt: deck(blurry).savedAt,
      snapshot: deck(blurry),
    });
    expect(parseExportText(text)).toMatchObject({ kind: "ok", snapshot: deck(blurry) });
  });

  it("E5 : un ancien deck s'ouvre comme avant, un numéro hors limite est refusé", () => {
    const old = parseStoredSnapshot({ ...deck(plain), revision: 1 });
    expect(old).toEqual({ ok: true, value: { ...deck(plain), revision: 1 } });
    for (const copyChoices of [[2], [-1], [0.5], Array(501).fill(0)])
      expect(
        parseStoredSnapshot({ ...deck({ ...mixed, ...{ copyChoices } }), revision: 1 }),
      ).toEqual({
        ok: false,
      });
  });

  it("E6 : deux decks aux choix différents sont différents", () => {
    expect(isSameDeck(deck(plain), deck(mixed))).toBe(false);
    expect(isSameDeck(deck(mixed), structuredClone(deck(mixed)))).toBe(true);
    expect(isSameDeck(deck(mixed), deck(chooseCopyCard(plain, 2, card("b"))))).toBe(false);
  });

  it("E3 : un visuel pour tous efface les choix, même si c'est celui de la ligne", () => {
    expect(chooseCard([mixed], 1, card("c"))[0]).toEqual({ ...plain, card: card("c") });
    expect(chooseCard([mixed], 1, card("a"))[0]).toEqual(plain);
  });
});

describe("reuseCards", () => {
  const card = (id: string): Card => ({
    id,
    name: "Sol Ring",
    set: "cmm",
    number: "1",
    lang: "en",
    faces: [],
  });
  const line = (over: Partial<DeckLine>): DeckLine => ({
    line: 1,
    quantity: 1,
    name: "Sol Ring",
    section: "main",
    ...over,
  });
  const previous = (entries: Array<{ line: DeckLine; card: Card | null; fallback?: boolean }>) =>
    entries.map(({ line: l, card: c, fallback = false }) => ({ line: l, card: c, fallback }));

  it("E1: une ligne identique garde sa carte, seule la nouvelle ligne est à chercher", () => {
    const result = reuseCards(
      [line({ line: 1 }), line({ line: 2, name: "Island" })],
      previous([{ line: line({ line: 1 }), card: card("a") }]),
    );
    expect(result[0]?.card.id).toBe("a");
    expect(result[1]).toBeNull();
  });

  it("E1: la casse et les espaces autour du nom ne changent pas l'identité", () => {
    const result = reuseCards(
      [line({ name: "  sol ring " })],
      previous([{ line: line({ name: "Sol Ring" }), card: card("a") }]),
    );
    expect(result[0]?.card.id).toBe("a");
  });

  it("E2: la quantité de la nouvelle liste gagne, la carte est gardée", () => {
    const result = reuseCards(
      [line({ quantity: 4 })],
      previous([{ line: line({ quantity: 1 }), card: card("a") }]),
    );
    expect(result[0]?.card.id).toBe("a");
  });

  it("E3: un doublon garde ses deux choix, dans l'ordre des lignes", () => {
    const result = reuseCards(
      [line({ line: 1 }), line({ line: 2 })],
      previous([
        { line: line({ line: 1 }), card: card("a") },
        { line: line({ line: 2 }), card: card("b"), fallback: true },
      ]),
    );
    expect(result.map((entry) => entry?.card.id)).toEqual(["a", "b"]);
    expect(result[1]?.fallback).toBe(true);
  });

  it("E3: une ancienne ligne ne sert qu'une seule fois", () => {
    const result = reuseCards(
      [line({ line: 1 }), line({ line: 2 })],
      previous([{ line: line({ line: 1 }), card: card("a") }]),
    );
    expect(result[0]?.card.id).toBe("a");
    expect(result[1]).toBeNull();
  });

  it("E4: changer l'extension ou le numéro relance la recherche", () => {
    expect(
      reuseCards(
        [line({ set: "mh1" })],
        previous([{ line: line({ set: "cmm" }), card: card("a") }]),
      )[0],
    ).toBeNull();
    expect(
      reuseCards(
        [line({ number: "2" })],
        previous([{ line: line({ number: "1" }), card: card("a") }]),
      )[0],
    ).toBeNull();
  });

  it("E4: changer la section relance la recherche", () => {
    expect(
      reuseCards(
        [line({ section: "sideboard" })],
        previous([{ line: line({ section: "main" }), card: card("a") }]),
      )[0],
    ).toBeNull();
  });

  it("E6: une carte absente la première fois est cherchée à nouveau", () => {
    expect(reuseCards([line({})], previous([{ line: line({}), card: null }]))[0]).toBeNull();
  });

  it("aucune ligne nouvelle : tout est gardé", () => {
    const result = reuseCards(
      [line({ line: 1 }), line({ line: 2, name: "Island" })],
      previous([
        { line: line({ line: 1 }), card: card("a") },
        { line: line({ line: 2, name: "Island" }), card: card("b") },
      ]),
    );
    expect(result.map((entry) => entry?.card.id)).toEqual(["a", "b"]);
  });
});
