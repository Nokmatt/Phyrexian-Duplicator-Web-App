import { expect, test } from "vitest";
import { checkCreationLine } from "../src/adapters/creations.ts";
import { parseExportText, serializeExport } from "../src/adapters/project-store.ts";
import {
  isVaultFile,
  MAX_VAULT_BYTES,
  restoreVault,
  type Shelf,
  saveVault,
  vaultFileName,
} from "../src/adapters/vault-file.ts";
import type { LibraryDeck, StoredDeckSnapshot } from "../src/domain/project.ts";

const AT = "2026-12-30T10:00:00.000Z";
const snapshotOf = (text: string): StoredDeckSnapshot => ({
  version: 1,
  savedAt: AT,
  text,
  status: "ready",
  entries: [],
  problems: [],
  printChoices: { sideboard: false, maybeboard: false, tokens: false },
});
const cardLine = (id: string, name = `Carte ${id}`) =>
  JSON.stringify({
    creation: {
      id,
      name,
      typeLine: "Créature",
      createdAt: AT,
      images: ["data:image/png;base64,iVBORw0KGgo="],
    },
  });

/** Un Vault en mémoire. `room` : combien d'écritures passent avant que la place manque. */
function vault(decks: [name: string, text: string][] = [], cards: string[] = [], room = Infinity) {
  const kept = decks.map(
    ([name, text], index): LibraryDeck => ({
      id: String(index),
      name,
      savedAt: AT,
      snapshot: snapshotOf(text),
    }),
  );
  const lines = new Map(cards.map((id) => [id, cardLine(id)]));
  let left = room;
  const shelf: Shelf = {
    decks: {
      listDecks: async () => ({
        kind: "ok",
        decks: kept.map(({ id, name, savedAt }) => ({
          id,
          name,
          savedAt,
          corrupt: false,
          cards: 0,
          faces: 0,
          covers: [],
          colors: "",
        })),
      }),
      getDeck: async (id) => {
        const deck = kept.find((each) => each.id === id);
        return deck ? { kind: "ok", deck } : { kind: "absent" };
      },
      exportDeck: async (id) => {
        const deck = kept.find((each) => each.id === id);
        return deck && deck.name !== "Trop gros"
          ? { ok: true, text: serializeExport(deck) }
          : { ok: false, reason: "exportTooLarge" };
      },
      importDeck: async (text, copyWord) => {
        const parsed = parseExportText(text);
        if (parsed.kind !== "ok") return { ok: false, reason: parsed.kind };
        if (left-- <= 0) return { ok: false, reason: "quota" };
        const isTaken = kept.some((each) => each.name === parsed.name);
        const name = isTaken ? `${parsed.name} (${copyWord})` : parsed.name;
        const id = String(kept.length);
        kept.push({ id, name, savedAt: parsed.savedAt, snapshot: parsed.snapshot });
        return { ok: true, id, name };
      },
    },
    cards: {
      ids: async () => [...lines.keys()],
      line: async (id) => lines.get(id) ?? null,
      check: checkCreationLine,
      add: async (line) => {
        if (left-- <= 0) throw new Error("Plus de place");
        lines.set(checkCreationLine(line)?.id ?? "", line);
      },
    },
  };
  return { shelf, lines, names: () => kept.map(({ name }) => name) };
}

async function fileOf({ shelf }: ReturnType<typeof vault>) {
  const saved = await saveVault(AT, undefined, shelf);
  if (saved.kind !== "ok") throw new Error(saved.kind);
  return saved;
}
const restore = (file: Blob, { shelf }: ReturnType<typeof vault>) =>
  restoreVault(file, "copie", undefined, shelf);
/** Change le texte du fichier. */
const edited = async (file: Blob, edit: (text: string) => string) =>
  new Blob([edit(await file.text())]);

const A = "aaaaaaaa";
const B = "bbbbbbbb";

test("63 E1 : le fichier porte la date de l'appareil", () => {
  expect(vaultFileName(new Date(2027, 0, 3, 23, 59))).toBe("Phyrexian Foundry 2027-01-03.json");
});

test("63 E1+E3 : tout revient dans un Vault vide, et une seule fois", async () => {
  const from = vault(
    [
      ["Un", "1 Sol Ring"],
      ["Deux", "1 Opt"],
    ],
    [A, B],
  );
  const { file, decks, cards, missing } = await fileOf(from);
  expect({ decks, cards, missing }).toEqual({ decks: 2, cards: 2, missing: 0 });

  const to = vault();
  expect(await restore(file, to)).toEqual({
    kind: "ok",
    added: { decks: 2, cards: 2 },
    present: { decks: 0, cards: 0 },
  });
  expect(to.names()).toEqual(["Un", "Deux"]);
  expect([...to.lines]).toEqual([...from.lines]);

  expect(await restore(file, to)).toEqual({
    kind: "ok",
    added: { decks: 0, cards: 0 },
    present: { decks: 2, cards: 2 },
  });
  expect(to.names()).toHaveLength(2);
});

test("63 E3 : même nom mais autre contenu, le deck arrive en copie", async () => {
  const { file } = await fileOf(vault([["Un", "1 Sol Ring"]]));
  const to = vault([["Un", "1 Opt"]]);
  expect(await restore(file, to)).toMatchObject({ kind: "ok", added: { decks: 1 } });
  expect(to.names()).toEqual(["Un", "Un (copie)"]);
});

test("63 E3 : deux decks pareils sous deux noms reviennent tous les deux", async () => {
  const { file } = await fileOf(
    vault([
      ["Un", "1 Opt"],
      ["Deux", "1 Opt"],
    ]),
  );
  const to = vault();
  await restore(file, to);
  expect(to.names()).toEqual(["Un", "Deux"]);
});

test("63 E3 : une carte déjà là n'est pas remplacée", async () => {
  const { file } = await fileOf(vault([], [A]));
  const to = vault([], [A]);
  to.lines.set(A, cardLine(A, "Ma version"));
  expect(await restore(file, to)).toMatchObject({ added: { cards: 0 }, present: { cards: 1 } });
  expect(to.lines.get(A)).toContain("Ma version");
});

test("63 : un deck que l'import refuserait ne gâche pas la sauvegarde", async () => {
  const saved = await fileOf(
    vault(
      [
        ["Trop gros", "x"],
        ["Un", "1 Opt"],
      ],
      [A],
    ),
  );
  expect(saved).toMatchObject({ decks: 1, cards: 1, missing: 1 });
  expect(await restore(saved.file, vault())).toMatchObject({ kind: "ok" });
});

test("63 E2 : une carte exportée seule rejoint les autres", async () => {
  const file = new Blob([cardLine(A)]);
  expect(await isVaultFile(file)).toBe(true);
  expect(await restore(file, vault())).toMatchObject({ kind: "ok", added: { cards: 1 } });
});

test("63 E2 : un deck exporté seul garde son chemin d'avant", async () => {
  const deck = serializeExport({ id: "1", name: "Un", savedAt: AT, snapshot: snapshotOf("1 Opt") });
  expect(await isVaultFile(new Blob([deck]))).toBe(false);
});

test.each([
  [
    "coupé à la dernière carte",
    (text: string) => text.slice(0, text.lastIndexOf("\n")),
    "truncated",
  ],
  ["coupé au milieu d'une ligne", (text: string) => text.slice(0, -20), "invalid"],
  ["un deck abîmé", (text: string) => text.replace('"status"', '"statut"'), "invalid"],
  ["une image abîmée", (text: string) => text.replace("image/png", "text/html"), "invalid"],
  ["une ligne inconnue", (text: string) => `${text}\n{"autre":1}`, "invalid"],
  [
    "une version future",
    (text: string) => text.replace('"vault":1', '"vault":2'),
    "unknownVersion",
  ],
  [
    "un en-tête sans nombres",
    (text: string) => text.replace('"decks":1', '"decks":"1"'),
    "invalid",
  ],
])("63 E5 : %s, rien n'est changé", async (_, edit, kind) => {
  const { file } = await fileOf(vault([["Un", "1 Opt"]], [A, B]));
  const to = vault();
  expect(await restore(await edited(file, edit), to)).toEqual({ kind });
  expect(to.names()).toEqual([]);
  expect(to.lines.size).toBe(0);
});

test("63 E5 : plus de 200 decks au total, rien n'est changé", async () => {
  const many = (count: number, word: string) =>
    Array.from({ length: count }, (_, n): [string, string] => [`${word} ${n}`, `${n + 1} ${word}`]);
  const { file } = await fileOf(vault(many(2, "Opt"), [A]));
  const full = vault(many(199, "Île"));
  expect(await restore(file, full)).toEqual({ kind: "tooManyDecks" });
  expect(full.names()).toHaveLength(199);
  expect(full.lines.size).toBe(0);
  expect(await restore(file, vault(many(198, "Île")))).toMatchObject({ kind: "ok" });
});

test("63 E5 : un fichier de plus de 2 Go est refusé sans être lu", async () => {
  const file = { size: MAX_VAULT_BYTES + 1 } as Blob;
  expect(await restore(file, vault())).toEqual({ kind: "vaultTooLarge" });
});

test("63 E5 : la place manque en route, le compte est juste et la reprise complète", async () => {
  const from = vault([["Un", "1 Opt"]], [A, B]);
  const { file } = await fileOf(from);
  const to = vault([], [], 2);
  expect(await restore(file, to)).toEqual({
    kind: "partial",
    added: { decks: 1, cards: 1 },
    present: { decks: 0, cards: 0 },
  });
  const again = vault([["Un", "1 Opt"]], [A]);
  expect(await restore(file, again)).toMatchObject({ kind: "ok", added: { decks: 0, cards: 1 } });
});

test("63 E6 : l'avancement va de 0 à 1 sans reculer, avec des noms", async () => {
  const from = vault([["Un", "1 Opt"]], [A, B]);
  const steps: [number, string][] = [];
  const show = (value: number, name: string) => steps.push([value, name]);
  const saved = await saveVault(AT, show, from.shelf);
  if (saved.kind !== "ok") throw new Error(saved.kind);
  expect(steps.map(([, name]) => name)).toEqual(["Un", `Carte ${A}`, `Carte ${B}`]);
  steps.length = 0;
  await restoreVault(saved.file, "copie", show, vault().shelf);
  const values = steps.map(([value]) => value);
  expect(values).toHaveLength(6);
  expect(values).toEqual(values.toSorted((a, b) => a - b));
  expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
});
