import { describe, expect, it, vi } from "vitest";
import { DeckLinkError, readDeckLink } from "../src/adapters/deck-links.ts";
import {
  type DeckLink,
  isDeckPreview,
  looksLikeDeck,
  parseDeckLink,
  writeDecklist,
} from "../src/domain/deck-link.ts";
import { parseDecklist } from "../src/domain/decklist.ts";

const ARCHIDEKT: DeckLink = { site: "archidekt", id: "42" };
const MOXFIELD: DeckLink = { site: "moxfield", id: "abcDEF_123" };
const EDHREC: DeckLink = { site: "edhrec", path: "atraxa-praetors-voice" };

/** Répond à l'état de l'aide, puis au deck. */
function network(answer: () => Response, helper = true) {
  const calls: string[] = [];
  const fetch: typeof globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url === "/aide/etat")
      return helper ? Response.json({ version: 1 }) : new Response("", { status: 404 });
    return answer();
  };
  return { fetch, calls };
}
const reasonOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "lu",
    (error) => (error instanceof DeckLinkError ? error.reason : error),
  );
const read = (text: string) =>
  parseDecklist(text).entries.map(({ line: _line, ...entry }) => entry);

describe("lien de deck (40)", () => {
  it("E1 : reconnaît chaque site, avec www, barre finale ou paramètres", () => {
    for (const link of [
      "https://archidekt.com/decks/42/mon-deck",
      " https://www.archidekt.com/decks/42/?tab=1 ",
      "archidekt.com/decks/42#haut",
    ])
      expect(parseDeckLink(link)).toEqual(ARCHIDEKT);
    expect(parseDeckLink("https://moxfield.com/decks/abcDEF_123/")).toEqual(MOXFIELD);
    expect(parseDeckLink("https://edhrec.com/average-decks/atraxa-praetors-voice")).toEqual(EDHREC);
    expect(parseDeckLink("https://edhrec.com/average-decks/krenko-mob-boss/budget")).toEqual({
      site: "edhrec",
      path: "krenko-mob-boss/budget",
    });
  });

  it("111 E3 : un commandant EDHREC et la page de ses decks mènent à son deck moyen", () => {
    for (const page of ["commanders", "decks"])
      expect(parseDeckLink(`https://edhrec.com/${page}/atraxa-praetors-voice?x=1`)).toEqual(EDHREC);
    expect(isDeckPreview("https://edhrec.com/deckpreview/kh0rElJiTJH-Q8qEmDayYw")).toBe(true);
    expect(isDeckPreview("https://edhrec.com/commanders/atraxa-praetors-voice")).toBe(false);
  });

  it("112 E3 : seul un texte fait de lignes de cartes passe pour une liste", () => {
    for (const text of ["1 Sol Ring", "Deck\n4x Opt (THB) 1 *F*\n2 Island\n\nSideboard\n1 Shock"])
      expect(looksLikeDeck(text)).toBe(true);
    for (const text of [
      "",
      "https://moxfield.com/decks/a",
      "Bonjour\n2 pains\nmerci",
      "2027-01-01",
    ])
      expect(looksLikeDeck(text)).toBe(false);
  });

  it("E1 : une liste, un lien dans une liste ou un autre site ne sont pas des liens de deck", () => {
    for (const text of [
      "",
      "4 Sol Ring",
      "4 Sol Ring\nhttps://archidekt.com/decks/42",
      "https://archidekt.com.exemple.fr/decks/42",
      "https://exemple.fr/?u=https://archidekt.com/decks/42",
      "https://archidekt.com/decks/abc",
      "https://edhrec.com/average-decks/../secret",
      "https://edhrec.com/cards/sol-ring",
      "https://edhrec.com/deckpreview/kh0rElJiTJH-Q8qEmDayYw",
    ])
      expect(parseDeckLink(text)).toBeNull();
  });

  it("E1 : la liste écrite se relit sans perte, même avec un numéro inhabituel", () => {
    const cards = [
      {
        quantity: 1,
        name: "Atraxa, Praetors' Voice",
        section: "commander",
        set: "mul",
        number: "33",
      },
      { quantity: 2, name: "Fire // Ice", section: "main", set: "cmm", number: "1★" },
      { quantity: 1, name: "Opt", section: "sideboard" },
      { quantity: 3, name: "Treasure", section: "tokens", set: "tmh3", number: "32" },
    ] as const;
    expect(read(writeDecklist([...cards]))).toEqual(cards);
    const odd = {
      quantity: 1,
      name: "Opt",
      section: "main",
      set: "trop-long",
      number: "a b",
    } as const;
    expect(read(writeDecklist([odd]))).toEqual([{ quantity: 1, name: "Opt", section: "main" }]);
  });

  it("E2 : Archidekt, avec commandant, réserve, Maybeboard, jetons et carte supprimée", async () => {
    const card = (
      name: string,
      categories: string[] | null,
      more: object = {},
      layout = "normal",
    ) => ({
      quantity: 1,
      categories,
      companion: null,
      deletedAt: null,
      card: { collectorNumber: "7", edition: { editioncode: "cmm" }, oracleCard: { name, layout } },
      ...more,
    });
    const category = (name: string, isPremier = false, includedInDeck = true) => ({
      name,
      isPremier,
      includedInDeck,
    });
    const { fetch, calls } = network(() =>
      Response.json({
        categories: [
          category("Commander", true),
          category("Sideboard"),
          category("Idées", false, false),
          category("Ramp"),
        ],
        cards: [
          card("Atraxa, Praetors' Voice", ["Commander"]),
          card("Sol Ring", ["Ramp", "Commander"], { quantity: 4 }),
          card("Opt", null),
          card("Duress", ["Sideboard"]),
          card("Shock", ["Idées"]),
          card("Treasure", ["Idées"], {}, "token"),
          card("Forest", ["Ramp"], { deletedAt: "2026-01-01" }),
        ],
      }),
    );
    const entries = parseDecklist(await readDeckLink(ARCHIDEKT, { fetch })).entries;
    expect(entries.map(({ quantity, name, section }) => [quantity, name, section])).toEqual([
      [1, "Atraxa, Praetors' Voice", "commander"],
      [4, "Sol Ring", "main"],
      [1, "Opt", "main"],
      [1, "Duress", "sideboard"],
      [1, "Shock", "maybeboard"],
      [1, "Treasure", "tokens"],
    ]);
    expect(entries[0]).toMatchObject({ set: "cmm", number: "7" });
    expect(calls).toEqual(["/aide/etat", "/aide/deck/archidekt/42"]);
  });

  it("E3 : EDHREC est lu directement, sans l'aide", async () => {
    const { fetch, calls } = network(
      () =>
        Response.json({
          deck: {
            commander: ["Atraxa, Praetors' Voice"],
            cards: { Artifact: [["Sol Ring", 1]], Land: [["Forest", 4]] },
          },
        }),
      false,
    );
    expect(await readDeckLink(EDHREC, { fetch })).toBe(
      "Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring\n4 Forest",
    );
    expect(calls).toEqual([
      "https://json.edhrec.com/pages/average-decks/atraxa-praetors-voice.json",
    ]);
  });

  it("E2 : Moxfield, une section par tableau", async () => {
    const board = (name: string) => ({
      cards: { x: { quantity: 1, card: { name, set: "thb", cn: "221" } } },
    });
    const { fetch } = network(() =>
      Response.json({
        boards: { mainboard: board("Opt"), commanders: board("Kroxa"), sideboard: board("Shock") },
      }),
    );
    expect(await readDeckLink(MOXFIELD, { fetch })).toBe(
      "Commander\n1 Kroxa (THB) 221\n\nDeck\n1 Opt (THB) 221\n\nSideboard\n1 Shock (THB) 221",
    );
  });

  it("E4+E5+E7 : chaque échec a sa raison", async () => {
    const answer = (status: number) => () => new Response("{}", { status });
    const of = (link: DeckLink, reply: () => Response, helper = true) =>
      reasonOf(readDeckLink(link, { fetch: network(reply, helper).fetch }));
    expect(await of(ARCHIDEKT, answer(200), false)).toBe("helper");
    expect(await of(ARCHIDEKT, answer(404))).toBe("missing");
    expect(await of(EDHREC, answer(403))).toBe("missing");
    expect(await of(MOXFIELD, answer(403))).toBe("refused");
    expect(await of(ARCHIDEKT, answer(502))).toBe("down");
    expect(await of(ARCHIDEKT, answer(200))).toBe("malformed");
    expect(await of(ARCHIDEKT, () => new Response("<html>"))).toBe("malformed");
    expect(await of(ARCHIDEKT, () => Response.json({ categories: [], cards: [] }))).toBe("missing");
    expect(
      await of(ARCHIDEKT, () => {
        throw new TypeError("coupé");
      }),
    ).toBe("down");
  });

  it("111 E4 : en ligne, le deck se demande sans détour, et un deuxième essai repart", async () => {
    vi.stubEnv("VITE_AIDE_URL", "https://aide.exemple.fr");
    vi.resetModules();
    try {
      const { readDeckLink: readOnline } = await import("../src/adapters/deck-links.ts");
      const calls: string[] = [];
      const fetch: typeof globalThis.fetch = async (input) => {
        calls.push(String(input));
        if (calls.length === 1) throw new TypeError("endormie");
        return Response.json({
          boards: { mainboard: { cards: { a: { quantity: 1, card: { name: "Opt" } } } } },
        });
      };
      await expect(readOnline(MOXFIELD, { fetch })).rejects.toMatchObject({ reason: "down" });
      expect(await readOnline(MOXFIELD, { fetch })).toBe("Deck\n1 Opt");
      const address = "https://aide.exemple.fr/aide/deck/moxfield/abcDEF_123";
      expect(calls).toEqual([address, address]);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});
