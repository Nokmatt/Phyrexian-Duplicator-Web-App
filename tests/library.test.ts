import { describe, expect, it } from "vitest";
import {
  createProjectStore,
  parseExportText,
  serializeExport,
} from "../src/adapters/project-store.ts";
import { parseDecklist } from "../src/domain/decklist.ts";
import {
  isSameDeck,
  MAX_LIBRARY_DECKS,
  pdfFileName,
  type StoredDeckSnapshot,
  suggestedDeckName,
  summarizeDeck,
  uniqueDeckName,
} from "../src/domain/project.ts";

const snapshot: StoredDeckSnapshot = {
  version: 1,
  savedAt: "2026-12-30T10:00:00.000Z",
  text: "1 Sol Ring",
  status: "ready",
  entries: [
    {
      line: { line: 1, quantity: 1, name: "Sol Ring", section: "main" },
      card: null,
      fallback: false,
    },
  ],
  problems: [],
  printChoices: { sideboard: false, maybeboard: false, tokens: false },
};

type FakeDb = {
  get: (store: string, key: string) => Promise<unknown>;
  getAll: (store: string) => Promise<unknown[]>;
  put: (store: string, value: Record<string, unknown>) => Promise<void>;
  delete: (store: string, key: string) => Promise<void>;
};

function fakeDb(): FakeDb {
  const stores = new Map<string, Map<string, Record<string, unknown>>>();
  const store = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const existing = stores.get(name);
    if (existing) return existing;
    const created = new Map<string, Record<string, unknown>>();
    stores.set(name, created);
    return created;
  };
  return {
    async get(name, key) {
      return store(name).get(key);
    },
    async getAll(name) {
      return [...store(name).values()];
    },
    async put(name, value) {
      store(name).set(String(value.id), value);
    },
    async delete(name, key) {
      store(name).delete(key);
    },
  };
}

function makeStore(db: FakeDb) {
  return createProjectStore({ open: async () => db as never });
}

describe("nom proposé", () => {
  it("propose le commandant de la section commander", () => {
    expect(
      suggestedDeckName([
        { line: { name: "Sol Ring", section: "main", quantity: 1 } },
        { line: { name: "Atraxa, praetor's apprentice", section: "commander", quantity: 1 } },
      ]),
    ).toBe("Atraxa, praetor's apprentice");
  });

  it("ne propose rien sans commandant, même avec des cartes", () => {
    expect(suggestedDeckName([{ line: { name: "Sol Ring", section: "main", quantity: 1 } }])).toBe(
      "",
    );
    expect(suggestedDeckName([])).toBe("");
  });

  it("génère un nom de copie libre", () => {
    expect(uniqueDeckName("Deck", new Set(["deck"]))).toBe("Deck (copie)");
    expect(uniqueDeckName("Deck", new Set(["deck", "deck (copie)"]))).toBe("Deck (copie 2)");
  });
});

describe("bibliothèque", () => {
  it("enregistre, refuse le doublon sans confirmation, remplace avec confirmation", async () => {
    const store = makeStore(fakeDb());
    await expect(store.saveNamed("Mon deck", snapshot)).resolves.toMatchObject({ ok: true });
    await expect(store.saveNamed("mon deck", snapshot)).resolves.toEqual({
      ok: false,
      reason: "duplicate",
    });
    await expect(store.saveNamed("Mon deck", snapshot, { overwrite: true })).resolves.toMatchObject(
      { ok: true },
    );
    const list = await store.listDecks();
    expect(list).toMatchObject({ kind: "ok", decks: [{ name: "Mon deck" }] });
  });

  it("refuse un nom vide ou trop long", async () => {
    const store = makeStore(fakeDb());
    await expect(store.saveNamed("  ", snapshot)).resolves.toEqual({
      ok: false,
      reason: "invalidName",
    });
    await expect(store.saveNamed("x".repeat(81), snapshot)).resolves.toEqual({
      ok: false,
      reason: "invalidName",
    });
  });

  it("gère 50 decks", async () => {
    const store = makeStore(fakeDb());
    for (let i = 1; i <= 50; i += 1) await store.saveNamed(`Deck ${i}`, snapshot);
    const list = await store.listDecks();
    expect(list.kind === "ok" && list.decks).toHaveLength(50);
  });

  it("montre un deck illisible sans bloquer les autres", async () => {
    const db = fakeDb();
    const store = makeStore(db);
    await store.saveNamed("Bonne", snapshot);
    await db.put("library", { id: "cassé", name: 42 });
    const list = await store.listDecks();
    expect(list.kind).toBe("ok");
    if (list.kind === "ok") {
      expect(list.decks).toHaveLength(2);
      expect(list.decks[0]).toMatchObject({ name: "Bonne", corrupt: false });
      expect(list.decks[1]).toMatchObject({ id: "cassé", corrupt: true, name: null });
    }
    await expect(store.getDeck("cassé")).resolves.toEqual({ kind: "corrupt" });
  });

  it("renomme, duplique et supprime", async () => {
    const store = makeStore(fakeDb());
    const saved = await store.saveNamed("Original", snapshot);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    await expect(store.renameDeck(saved.id, "Renommé")).resolves.toEqual({ ok: true });
    const dup = await store.duplicateDeck(saved.id);
    expect(dup).toMatchObject({ ok: true, name: "Renommé (copie)" });
    await expect(store.deleteDeck(saved.id)).resolves.toEqual({ ok: true });
    await expect(store.getDeck(saved.id)).resolves.toEqual({ kind: "absent" });
  });

  it("renommer sur un nom déjà pris avec confirmation remplace l'ancien deck", async () => {
    const store = makeStore(fakeDb());
    const alpha = await store.saveNamed("Alpha", snapshot);
    const beta = await store.saveNamed("Beta", snapshot);
    expect(alpha.ok && beta.ok).toBe(true);
    if (!alpha.ok || !beta.ok) return;
    await expect(store.renameDeck(beta.id, "Alpha")).resolves.toEqual({
      ok: false,
      reason: "duplicate",
    });
    await expect(store.renameDeck(beta.id, "Alpha", { overwrite: true })).resolves.toEqual({
      ok: true,
    });
    const list = await store.listDecks();
    expect(list.kind).toBe("ok");
    if (list.kind === "ok") {
      expect(list.decks.filter((d) => d.name === "Alpha")).toHaveLength(1);
      expect(list.decks).toHaveLength(1);
    }
    await expect(store.getDeck(alpha.id)).resolves.toEqual({ kind: "absent" });
    const renamed = await store.getDeck(beta.id);
    expect(renamed).toMatchObject({ kind: "ok", deck: { id: beta.id, name: "Alpha" } });
  });

  it("aller-retour export puis import : le deck est identique", async () => {
    const store = makeStore(fakeDb());
    const saved = await store.saveNamed("Aller-retour", snapshot);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const exported = await store.exportDeck(saved.id);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    const imported = await store.importDeck(exported.text);
    expect(imported).toMatchObject({ ok: true, name: "Aller-retour (copie)" });
    if (!imported.ok) return;
    const opened = await store.getDeck(imported.id);
    expect(opened.kind).toBe("ok");
    if (opened.kind === "ok") {
      expect(opened.deck.snapshot).toEqual(snapshot);
      expect(opened.deck.savedAt).toBe(snapshot.savedAt);
    }
  });

  it("rejette un import trop gros, d'une version inconnue ou abîmé", async () => {
    const store = makeStore(fakeDb());
    await expect(store.importDeck("x".repeat(1_000_001))).resolves.toEqual({
      ok: false,
      reason: "tooLarge",
    });
    await expect(store.importDeck(JSON.stringify({ version: 99 }))).resolves.toEqual({
      ok: false,
      reason: "unknownVersion",
    });
    await expect(store.importDeck("{abîmé")).resolves.toEqual({ ok: false, reason: "invalid" });
    expect(parseExportText("x".repeat(1_000_001))).toEqual({ kind: "tooLarge" });
  });

  it("sérialise un export versionné", () => {
    const text = serializeExport({ id: "1", name: "A", savedAt: snapshot.savedAt, snapshot });
    const parsed = parseExportText(text);
    expect(parsed).toMatchObject({ kind: "ok", name: "A" });
  });
});

/** Un deck préparé : carte trouvée, quantité changée et carte mise à 0. */
const imageUrl = "https://cards.scryfall.io/normal/front/a.jpg";
const card = (previewUrl: string) => ({
  id: "c21-263",
  name: "Sol Ring",
  set: "c21",
  number: "263",
  lang: "fr",
  faces: [{ name: "Sol Ring", previewUrl, originalUrl: imageUrl }],
});
const prepared: StoredDeckSnapshot = {
  ...snapshot,
  text: "4 Sol Ring\n2 Island",
  entries: [
    {
      line: { line: 1, quantity: 7, name: "Sol Ring", section: "main", set: "c21", number: "263" },
      card: card(imageUrl),
      fallback: false,
      lastNonZero: 4,
    },
    {
      line: { line: 2, quantity: 0, name: "Island", section: "main" },
      card: null,
      fallback: false,
      lastNonZero: 2,
    },
  ],
};
const file = (deck: unknown, name = "Reçu") =>
  JSON.stringify({ version: 1, name, savedAt: snapshot.savedAt, snapshot: deck });

describe("bibliothèque : contenu gardé et fichiers reçus", () => {
  it("garde les cartes, les quantités et les cartes à 0", async () => {
    const store = makeStore(fakeDb());
    const saved = await store.saveNamed("Préparé", prepared);
    if (!saved.ok) throw new Error(saved.reason);
    const opened = await store.getDeck(saved.id);
    expect(opened.kind === "ok" && opened.deck.snapshot).toEqual(prepared);
    await expect(store.isInLibrary(prepared)).resolves.toBe(true);
    const changed = structuredClone(prepared);
    if (changed.entries[0]) changed.entries[0].line.quantity = 8;
    await expect(store.isInLibrary(changed)).resolves.toBe(false);
    expect(isSameDeck(prepared, { ...prepared, savedAt: "2027-01-01T00:00:00.000Z" })).toBe(true);
    expect(
      isSameDeck(prepared, {
        ...prepared,
        printChoices: { sideboard: true, maybeboard: false, tokens: true },
      }),
    ).toBe(false);
  });

  it.each([
    ["une adresse étrangère", "https://exemple.invalid/a.png"],
    ["une adresse qui imite Scryfall", "https://cards.scryfall.io.exemple.invalid/a.png"],
    ["une adresse javascript:", "javascript:alert(1)"],
  ])("refuse un fichier avec %s, sans rien changer", async (_label, url) => {
    const store = makeStore(fakeDb());
    const entries = [{ ...prepared.entries[0], card: card(url) }];
    await expect(store.importDeck(file({ ...prepared, entries }))).resolves.toEqual({
      ok: false,
      reason: "invalid",
    });
    await expect(store.listDecks()).resolves.toEqual({ kind: "ok", decks: [] });
  });

  it("refuse les valeurs hors limites d'un fichier", async () => {
    const store = makeStore(fakeDb());
    const [entry] = prepared.entries;
    if (!entry) throw new Error("entrée absente");
    const refused = [
      file({ ...prepared, entries: [{ ...entry, line: { ...entry.line, quantity: 501 } }] }),
      file({ ...prepared, entries: [{ ...entry, lastNonZero: 501 }] }),
      file({ ...prepared, entries: Array(1_001).fill({ ...entry, card: null }) }),
      file({ ...prepared, text: "  " }),
      file({ ...prepared, savedAt: "hier" }),
      file(prepared, "x".repeat(81)),
      file(prepared, "   "),
    ];
    for (const text of refused)
      await expect(store.importDeck(text)).resolves.toEqual({ ok: false, reason: "invalid" });
    await expect(store.importDeck(file(prepared, "x".repeat(80)))).resolves.toMatchObject({
      ok: true,
    });
  });

  it("coût de mana : gardé, facultatif pour un ancien deck, et refusé s'il est mal écrit", () => {
    const withParts = (parts?: object[]) => {
      const deck = structuredClone(prepared);
      Object.assign(deck.entries[0]?.card?.faces[0] ?? {}, parts ? { parts } : {});
      return parseExportText(file(deck));
    };
    const parts = [{ name: "Sol Ring", manaCost: "{1}" }, { name: "Inconnu" }];
    const read = withParts(parts);
    expect(read.kind === "ok" && read.snapshot.entries[0]?.card?.faces[0]?.parts).toEqual(parts);
    expect(withParts().kind).toBe("ok");
    expect(withParts([{ name: "Sol Ring", manaCost: "<img src=x>" }]).kind).not.toBe("ok");
    expect(withParts(Array(6).fill({ name: "A" })).kind).not.toBe("ok");
  });

  it("résumé : compte ce qui s'imprime, commandant en premier", () => {
    const url = (id: string) => `https://cards.scryfall.io/normal/${id}.jpg`;
    const text = "Deck\n2 A\n1 B\n\nSideboard\n3 C\n\nCommander\n1 D";
    const entries = parseDecklist(text).entries.map((line) => ({
      line: { ...line, quantity: line.name === "B" ? 0 : line.quantity },
      card: card(url(line.name)),
      fallback: false,
    }));
    expect(summarizeDeck({ text, entries })).toEqual({
      cards: 3,
      faces: 3,
      covers: [url("D"), url("A")],
      colors: "",
    });
    const costs: Record<string, string> = { A: "{2}{U/R}", C: "{G}", D: "{W}{U}" };
    const colored = entries.map((entry) => ({
      ...entry,
      card: {
        ...entry.card,
        faces: entry.card.faces.map((face) => ({
          ...face,
          parts: [{ name: entry.line.name, manaCost: costs[entry.line.name] }],
        })),
      },
    }));
    // Dans l'ordre d'une carte ; la réserve, qui ne s'imprime pas ici, ne compte pas.
    expect(summarizeDeck({ text, entries: colored }).colors).toBe("{W}{U}{R}");
    const printChoices = { sideboard: true, maybeboard: false, tokens: false };
    expect(summarizeDeck({ text, entries, printChoices }).cards).toBe(6);
    // Liste changée sans être préparée : ni l'ancien compte, ni les anciennes images.
    const changed = { text: "4 Sol Ring\n1 Island", entries };
    expect(summarizeDeck(changed)).toEqual({ cards: 5, faces: 5, covers: [], colors: "" });
  });

  it("un champ inconnu d'un fichier n'est jamais enregistré", async () => {
    const store = makeStore(fakeDb());
    const imported = await store.importDeck(file({ ...prepared, piège: "<script>" }));
    if (!imported.ok) throw new Error(imported.reason);
    const opened = await store.getDeck(imported.id);
    expect(opened.kind === "ok" && opened.deck.snapshot).toEqual(prepared);
  });

  it("une copie garde un nom de 80 caractères au plus, et reste unique", async () => {
    const store = makeStore(fakeDb());
    const long = "x".repeat(80);
    const saved = await store.saveNamed(long, snapshot);
    if (!saved.ok) throw new Error(saved.reason);
    const names = [];
    for (let i = 0; i < 3; i += 1) {
      const copy = await store.duplicateDeck(saved.id);
      if (copy.ok) names.push(copy.name);
    }
    expect(new Set(names).size).toBe(3);
    expect(names.every((name) => name.length <= 80)).toBe(true);
    expect(names[1]).toMatch(/ \(copie 2\)$/);
  });

  it("refuse un deck de plus que la limite, sans bloquer un remplacement", async () => {
    const store = makeStore(fakeDb());
    for (let i = 0; i < MAX_LIBRARY_DECKS; i += 1) await store.saveNamed(`Deck ${i}`, snapshot);
    const full = { ok: false, reason: "libraryFull" };
    await expect(store.saveNamed("Un de trop", snapshot)).resolves.toEqual(full);
    await expect(store.importDeck(file(prepared))).resolves.toEqual(full);
    await expect(store.saveNamed("Deck 1", prepared, { overwrite: true })).resolves.toMatchObject({
      ok: true,
    });
  });

  it("dit pourquoi une écriture échoue", async () => {
    const db = fakeDb();
    const store = makeStore(db);
    const saved = await store.saveNamed("Deck", snapshot);
    if (!saved.ok) throw new Error(saved.reason);
    db.put = async () => {
      throw new DOMException("plein", "QuotaExceededError");
    };
    db.delete = async () => {
      throw new Error("refusé");
    };
    const quota = { ok: false, reason: "quota" };
    await expect(store.duplicateDeck(saved.id)).resolves.toEqual(quota);
    await expect(store.renameDeck(saved.id, "Autre")).resolves.toEqual(quota);
    await expect(store.deleteDeck(saved.id)).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("base retenue par un autre onglet : répond tout de suite, puis reprend", async () => {
    const db = fakeDb();
    let release = () => {};
    const store = createProjectStore({
      open: ({ onBlocked }) => {
        onBlocked();
        return new Promise((resolve) => {
          release = () => resolve(db as never);
        });
      },
    });
    await expect(store.load()).resolves.toEqual({ kind: "blocked" });
    await expect(store.listDecks()).resolves.toEqual({ kind: "blocked" });
    await expect(store.saveNamed("Deck", snapshot)).resolves.toEqual({
      ok: false,
      reason: "blocked",
    });
    release();
    await Promise.resolve();
    await expect(store.listDecks()).resolves.toEqual({ kind: "ok", decks: [] });
  });
});

describe("nom du fichier PDF", () => {
  it("E4 : le commandant, sans les caractères interdits, sinon le nom du site", () => {
    expect(pdfFileName("Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring")).toBe(
      "Atraxa, Praetors' Voice.pdf",
    );
    expect(pdfFileName("Commander\n1 Esika, God of the Tree // The Prismatic Bridge")).toBe(
      "Esika, God of the Tree The Prismatic Bridge.pdf",
    );
    expect(pdfFileName("1 Sol Ring")).toBe("phyrexian-foundry.pdf");
    expect(pdfFileName("")).toBe("phyrexian-foundry.pdf");
  });
});
