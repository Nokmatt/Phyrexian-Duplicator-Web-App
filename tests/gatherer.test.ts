import { describe, expect, it, vi } from "vitest";
import {
  GathererError,
  gathererSlug,
  hasAide,
  listGathererPrintings,
} from "../src/adapters/gatherer.ts";
import type { Card } from "../src/domain/card.ts";
import { isCardImage } from "../src/domain/card.ts";

const HEX_A = "a".repeat(64);
const HEX_B = "b".repeat(64);
const HEX_C = "c".repeat(64);

const edition = (overrides: Record<string, unknown> = {}) => ({
  id: "ed-1",
  name: "Anneau solaire",
  oracleName: "Sol Ring",
  set: "CMM",
  setName: "Commander Masters",
  number: "396",
  lang: "fr",
  releasedAt: "2023-08-04",
  faces: [{ name: "Anneau solaire", file: `medium/${HEX_A}.png` }],
  ...overrides,
});

const page = (pageNumber: number, pages: number, editions: unknown[]) =>
  Response.json({ page: pageNumber, pages, editions });

type Reply = Response | Error;
function fakeFetch(...replies: Reply[]) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    const reply = replies.shift();
    if (!reply) throw new Error("requête inattendue");
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return { fetch };
}

const baseCard: Card = {
  id: "base",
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
      parts: [{ name: "Sol Ring", manaCost: "{1}" }],
    },
  ],
};

describe("hasAide", () => {
  it("E1: vrai si { version: 1 }, et une seule requête pour le même fetch", async () => {
    const { fetch } = fakeFetch(Response.json({ version: 1 }));
    await expect(hasAide({ fetch })).resolves.toBe(true);
    await expect(hasAide({ fetch })).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0]?.[0])).toBe("/aide/etat");
  });

  it("E1: faux sans erreur si panne, version inattendue ou JSON inattendu", async () => {
    await expect(
      hasAide({ fetch: fakeFetch(new TypeError("Failed to fetch")).fetch }),
    ).resolves.toBe(false);
    await expect(hasAide({ fetch: fakeFetch(Response.json({ version: 2 })).fetch })).resolves.toBe(
      false,
    );
    await expect(
      hasAide({ fetch: fakeFetch(new Response("<html/>", { status: 200 })).fetch }),
    ).resolves.toBe(false);
    await expect(
      hasAide({ fetch: fakeFetch(new Response("panne", { status: 503 })).fetch }),
    ).resolves.toBe(false);
  });

  it("E1: abandonne après 2 s", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      init?.signal?.throwIfAborted();
      return Response.json({ version: 1 });
    });
    await expect(hasAide({ fetch })).resolves.toBe(false);
    expect(timeout).toHaveBeenCalledWith(2000);
    timeout.mockRestore();
  });
});

describe("gathererSlug", () => {
  it("E2: slugs attendus", () => {
    expect(gathererSlug("Sol Ring")).toBe("sol-ring");
    expect(gathererSlug("Urza's Saga")).toBe("urzas-saga");
    expect(gathererSlug("Fire // Ice")).toBe("fire");
    expect(gathererSlug("Lim-Dûl's Vault")).toBe("lim-duls-vault");
  });
});

describe("listGathererPrintings", () => {
  it("E2: deux pages françaises puis une anglaise, double face, onPage après chaque page", async () => {
    const secondFace = { name: "Ice", file: `medium/${HEX_B}.png` };
    const doubleCard: Card = {
      ...baseCard,
      name: "Fire // Ice",
      faces: [
        {
          name: "Fire",
          previewUrl: "https://cards.scryfall.io/normal/f.jpg",
          originalUrl: "https://cards.scryfall.io/png/f.png",
        },
        {
          name: "Ice",
          previewUrl: "https://cards.scryfall.io/normal/i.jpg",
          originalUrl: "https://cards.scryfall.io/png/i.png",
        },
      ],
    };
    const { fetch } = fakeFetch(
      page(1, 2, [
        edition({
          id: "fr-1",
          oracleName: "Fire",
          faces: [{ name: "Fire", file: `medium/${HEX_A}.png` }, secondFace],
        }),
      ]),
      page(2, 2, [
        edition({
          id: "fr-2",
          oracleName: "fire",
          faces: [{ name: "Fire", file: `medium/${HEX_C}.png` }, secondFace],
        }),
      ]),
      page(1, 1, [
        edition({
          id: "en-1",
          lang: "en",
          oracleName: "Fire // Ice",
          faces: [{ name: "Fire", file: `medium/${HEX_A}.png` }, secondFace],
        }),
      ]),
    );
    const calls: { count: number; info: unknown }[] = [];
    const printings = await listGathererPrintings(doubleCard, {
      fetch,
      onPage: (all, info) => calls.push({ count: all.length, info }),
    });
    expect(printings.map((p) => p.card.id)).toEqual([
      "gatherer:fr-1",
      "gatherer:fr-2",
      "gatherer:en-1",
    ]);
    expect(calls).toEqual([
      { count: 1, info: { lang: "fr", page: 1, pages: 2 } },
      { count: 2, info: { lang: "fr", page: 2, pages: 2 } },
      { count: 3, info: { lang: "en", page: 1, pages: 1 } },
    ]);
    expect(
      fetch.mock.calls.map((c) =>
        new URL(String(c[0]), "http://site.test").searchParams.get("lang"),
      ),
    ).toEqual(["fr", "fr", "en"]);
    expect(printings[0]?.card.faces[0]).toMatchObject({
      previewUrl: `https://gatherer-static.wizards.com/Cards/medium/${HEX_A}.png`,
      originalUrl: `https://gatherer-static.wizards.com/Cards/medium/${HEX_A}.png`,
    });
    expect(printings[0]).toMatchObject({
      source: "gatherer",
      fullArt: false,
      foil: false,
      highRes: undefined,
      setName: "Commander Masters",
      releasedAt: "2023-08-04",
    });
    expect(printings[0]?.card).toMatchObject({
      oracleId: "oracle-1",
      name: "Fire // Ice",
      set: "cmm",
      lang: "fr",
    });
    expect(isCardImage(printings[0]?.card.faces[0]?.previewUrl ?? "")).toBe(true);
  });

  it("E2/E3: édition d'une autre carte, édition mal formée et nombre de faces différent sont ignorées", async () => {
    const { fetch } = fakeFetch(
      page(1, 1, [
        edition({ id: "autre", oracleName: "Lightning Bolt" }),
        edition({ id: "abime", faces: "pas-un-tableau" }),
        edition({
          id: "deux-faces",
          faces: [
            { name: "Sol Ring", file: `medium/${HEX_A}.png` },
            { name: "X", file: `medium/${HEX_B}.png` },
          ],
        }),
        edition({ id: "bonne", oracleName: "sol ring" }),
      ]),
      new Response("absente", { status: 404 }),
    );
    const printings = await listGathererPrintings(baseCard, { fetch });
    expect(printings.map((p) => p.card.id)).toEqual(["gatherer:bonne"]);
  });

  it("Ticket 41, E13: la première face du nom anglais accompagne la demande", async () => {
    const { fetch } = fakeFetch(page(1, 1, []), page(1, 1, []));
    await listGathererPrintings({ ...baseCard, name: "Fire // Ice" }, { fetch });
    const asked = fetch.mock.calls.map((c) => new URL(String(c[0]), "http://site.test"));
    expect(asked.map((url) => url.searchParams.get("nom"))).toEqual(["Fire", "Fire"]);
  });

  it("E4: 404 dans une seule langue n'est pas une erreur", async () => {
    const { fetch } = fakeFetch(
      new Response("absente", { status: 404 }),
      page(1, 1, [edition({ id: "en-1", lang: "en" })]),
    );
    await expect(listGathererPrintings(baseCard, { fetch })).resolves.toHaveLength(1);
  });

  it("E4: 404 dans les deux langues donne GathererError unknown", async () => {
    const { fetch } = fakeFetch(
      new Response("absente", { status: 404 }),
      new Response("absente", { status: 404 }),
    );
    await expect(listGathererPrintings(baseCard, { fetch })).rejects.toMatchObject({
      name: "GathererError",
      reason: "unknown",
    });
    await expect(
      listGathererPrintings(baseCard, {
        fetch: fakeFetch(
          new Response("absente", { status: 404 }),
          new Response("absente", { status: 404 }),
        ).fetch,
      }),
    ).rejects.toBeInstanceOf(GathererError);
  });

  it("E4: panne au milieu donne GathererError down", async () => {
    const { fetch } = fakeFetch(page(1, 2, [edition()]), new Response("panne", { status: 503 }));
    await expect(listGathererPrintings(baseCard, { fetch })).rejects.toMatchObject({
      name: "GathererError",
      reason: "down",
    });
    const html = fakeFetch(
      new Response("<html/>", { status: 200 }),
      new Response("absente", { status: 404 }),
    );
    await expect(listGathererPrintings(baseCard, { fetch: html.fetch })).rejects.toMatchObject({
      reason: "down",
    });
  });

  it("E4: le signal arrête la lecture", async () => {
    const controller = new AbortController();
    controller.abort();
    const { fetch } = fakeFetch(page(1, 1, [edition()]));
    await expect(
      listGathererPrintings(baseCard, { fetch, signal: controller.signal }),
    ).rejects.toBe(controller.signal.reason);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("E5: isCardImage n'admet que Scryfall et le fichier Gatherer strict", () => {
    expect(isCardImage("https://cards.scryfall.io/normal/x.jpg")).toBe(true);
    expect(isCardImage(`https://gatherer-static.wizards.com/Cards/medium/${HEX_A}.png`)).toBe(true);
    expect(isCardImage(`https://gatherer-static.wizards.com/Cards/small/${HEX_A}.png`)).toBe(false);
    expect(
      isCardImage(`https://gatherer-static.wizards.com/Cards/medium/${"a".repeat(63)}.png`),
    ).toBe(false);
    expect(isCardImage("https://exemple.org/medium/x.png")).toBe(false);
  });
});
