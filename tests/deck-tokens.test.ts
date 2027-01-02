import { describe, expect, it, vi } from "vitest";
import { findDeckTokens } from "../src/adapters/deck-tokens.ts";
import type { Card } from "../src/domain/card.ts";
import { appendTokens, missingTokens, withMakers } from "../src/domain/deck-tokens.ts";
import { parseDecklist } from "../src/domain/decklist.ts";

const card = (name: string, oracleId?: string): Card => ({
  id: name,
  name,
  set: "cmm",
  number: "1",
  lang: "fr",
  faces: [],
  ...(oracleId ? { oracleId } : {}),
});
const raw = (id: string, name: string, oracleId: string, all_parts?: object[]) => ({
  id,
  layout: id.startsWith("t") ? "token" : "normal",
  name,
  oracle_id: oracleId,
  set: "tcmm",
  collector_number: id.replace(/\D/g, "") || "1",
  lang: "en",
  image_uris: {
    normal: "https://cards.scryfall.io/normal/a.jpg",
    png: "https://cards.scryfall.io/png/a.png",
  },
  ...(all_parts ? { all_parts } : {}),
});
const part = (id: string, component: string, name: string, type_line: string) => ({
  id,
  component,
  name,
  type_line,
});
const TREASURE = {
  name: "Treasure",
  set: "tcmm",
  number: "48",
  oracleId: "o-treasure",
  makers: ["Smothering Tithe", "Palace Jailer"],
};

describe("jetons du deck", () => {
  it("Mue et mégamue partagent une aide Morph même sans lien, y compris au verso", async () => {
    const data = [
      { ...raw("s1", "A", "o1"), oracle_text: "Flying\nMorph {2}" },
      { ...raw("s2", "B", "o2"), card_faces: [{ oracle_text: "Megamorph {G}" }] },
      { ...raw("s3", "C", "o3"), oracle_text: "Creatures with morph cost less." },
    ];
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ data }))
      .mockResolvedValueOnce(Response.json({ data: [raw("t1", "Morph", "o4")] }));
    const tokens = await findDeckTokens([card("A"), card("B"), card("C")], {
      fetch,
      wait: async () => {},
    });
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body)).identifiers).toEqual([
      { name: "Morph" },
    ]);
    expect(tokens).toMatchObject([{ name: "Morph", makers: ["A", "B"] }]);
  });

  it("E2+E3 : jetons, emblèmes et cartes d'aide, une fois chacun, jamais une carte du jeu", async () => {
    const pages = [
      [
        raw("s1", "Smothering Tithe", "o1", [
          part("s1", "combo_piece", "Smothering Tithe", "Enchantment"),
          part("t48", "token", "Treasure", "Token Artifact — Treasure"),
        ]),
        raw("s2", "Palace Jailer", "o2", [
          part("t22", "token", "Treasure", "Token Artifact — Treasure"),
          part("t16", "combo_piece", "The Monarch", "Card"),
          part("t80", "combo_piece", "Elspeth Emblem", "Emblem — Elspeth"),
          part("t13", "combo_piece", "Innistrad Checklist", "Card"),
          part("m1", "meld_part", "Brisela", "Legendary Creature"),
        ]),
        raw("s3", "Island", "o3"),
      ],
      [
        raw("t48", "Treasure", "o-treasure"),
        raw("t22", "Treasure", "o-treasure"),
        raw("t16", "The Monarch", "o-monarch"),
        raw("t80", "Elspeth Emblem", "o-emblem"),
      ],
    ];
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ data: pages.shift() }),
    );
    const onProgress = vi.fn();
    const tokens = await findDeckTokens(
      [card("Smothering Tithe", "o1"), card("Smothering Tithe", "o1"), card("Palace Jailer")],
      { fetch, wait: async () => {}, onProgress },
    );
    const asked = fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).identifiers);
    expect(asked).toEqual([
      [{ oracle_id: "o1" }, { name: "Palace Jailer" }],
      [{ id: "t48" }, { id: "t22" }, { id: "t16" }, { id: "t80" }],
    ]);
    expect(tokens.map(({ name }) => name)).toEqual(["Treasure", "The Monarch", "Elspeth Emblem"]);
    expect(tokens[0]).toEqual(TREASURE);
    expect(onProgress.mock.lastCall).toEqual([1]);
  });

  it("E8 : Morph et Manifest, simples « Creature » chez Scryfall, sont des jetons ; pas une carte liée", async () => {
    const haruspex = raw("s1", "Grim Haruspex", "o1", [
      part("s1", "combo_piece", "Grim Haruspex", "Creature — Human Wizard"),
      part("t30", "combo_piece", "Morph", "Creature"),
      part("t29", "combo_piece", "Manifest", "Creature"),
      part("s9", "combo_piece", "Zombie Master", "Creature — Zombie"),
    ]);
    const pages = [
      [
        haruspex,
        { ...raw("s2", "Queen", "o2"), oracle_text: "When it enters, you become the monarch." },
      ],
      [
        { ...raw("t30", "Morph", "o-morph"), type_line: "Creature" },
        { ...raw("t29", "Manifest", "o-manifest"), type_line: "Creature" },
        { ...raw("s9", "Zombie Master", "o-master"), type_line: "Creature — Zombie" },
        { ...raw("t16", "The Monarch", "o-monarch"), type_line: "Card" },
      ],
    ];
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ data: pages.shift() }),
    );
    const tokens = await findDeckTokens([card("Grim Haruspex", "o1"), card("Queen", "o2")], {
      fetch,
      wait: async () => {},
    });
    expect(tokens.map(({ name }) => name)).toEqual(["Morph", "Manifest", "The Monarch"]);
    expect(tokens.at(-1)?.makers).toEqual(["Queen"]);
    // Le monarque n'était pas lié : il est demandé par son nom.
    const [, asked] = fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(asked.identifiers.at(-1)).toEqual({ name: "The Monarch" });
  });

  it("E2 : un deck sans jeton ne demande rien de plus", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ data: [raw("s3", "Island", "o3")] }),
    );
    expect(await findDeckTokens([card("Island")], { fetch, wait: async () => {} })).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("E3 : les jetons s'écrivent dans leur section, et se relisent", () => {
    const soldier = {
      name: "Soldier",
      set: "tfrc",
      number: "3",
      oracleId: "o-soldier",
      makers: [],
    };
    const text = appendTokens("1 Smothering Tithe\n\nSideboard\n1 Opt\n", [TREASURE, soldier]);
    expect(text).toBe(
      "1 Smothering Tithe\n\nSideboard\n1 Opt\n\nTokens\n1 Treasure (TCMM) 48\n1 Soldier (TFRC) 3",
    );
    const { entries, problems } = parseDecklist(text);
    expect(problems).toEqual([]);
    expect(entries.map(({ name, section }) => `${section} ${name}`)).toEqual([
      "main Smothering Tithe",
      "sideboard Opt",
      "tokens Treasure",
      "tokens Soldier",
    ]);
  });

  it("85 : chaque jeton retient ses cartes, une carte du même nom ne retient rien", () => {
    const [line] = parseDecklist("Tokens\n2 Treasure").entries;
    if (!line) throw new Error("ligne absente");
    const held = { line, card: card("Treasure", "o-treasure") };
    const main = { line: { ...line, section: "main" as const }, card: card("Treasure") };
    expect(withMakers([held, main], [TREASURE])).toEqual([
      { ...held, makers: TREASURE.makers },
      main,
    ]);
  });

  it("E3+E4 : un jeton déjà là est reconnu, un autre jeton du même nom est ajouté", () => {
    const [line] = parseDecklist("Tokens\n2 Treasure").entries;
    if (!line) throw new Error("ligne absente");
    const other = { ...TREASURE, oracleId: "o-other", number: "9" };
    const present = [{ line, card: card("Treasure", "o-treasure") }];
    expect(missingTokens([TREASURE, other], present)).toEqual([other]);
    expect(missingTokens([TREASURE], [{ line, card: null }])).toEqual([]);
    expect(missingTokens([TREASURE], [{ line: { ...line, section: "main" }, card: null }])).toEqual(
      [TREASURE],
    );
  });
});
