import { afterEach, describe, expect, it, vi } from "vitest";
import { type AllPrintingsStep, listAllPrintings } from "../src/adapters/all-printings.ts";
import type { Card } from "../src/domain/card.ts";

const HEX = "a".repeat(64);

const card: Card = {
  id: "base",
  oracleId: "oracle-sol",
  name: "Sol Ring",
  set: "cmm",
  number: "1",
  lang: "en",
  faces: [
    {
      name: "Sol Ring",
      previewUrl: "https://cards.scryfall.io/normal/x.jpg",
      originalUrl: "https://cards.scryfall.io/png/x.png",
    },
  ],
};

const scryfallCard = {
  id: "sol-cmm-1-en",
  name: "Sol Ring",
  set: "cmm",
  set_name: "Commander Masters",
  collector_number: "1",
  lang: "en",
  oracle_id: "oracle-sol",
  image_status: "highres_scan",
  released_at: "2023-08-04",
  image_uris: {
    normal: "https://cards.scryfall.io/normal/x.jpg",
    png: "https://cards.scryfall.io/png/x.png",
  },
};

const gathererEdition = {
  id: "g-1",
  name: "Anneau solaire",
  oracleName: "Sol Ring",
  set: "CMM",
  setName: "Commander Masters",
  number: "1",
  lang: "fr",
  releasedAt: "2023-08-04",
  faces: [{ name: "Anneau solaire", file: `medium/${HEX}.png` }],
};

function stubFetch(handler: (url: string) => Response | Promise<Response>) {
  const fetchMock = vi.fn<typeof globalThis.fetch>(async (input) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return handler(url);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("listAllPrintings", () => {
  it("E1+E3: Scryfall d'abord, puis Gatherer, une étape par page", async () => {
    const fetchMock = stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com"))
        return Response.json({ data: [scryfallCard], total_cards: 1 });
      if (url.includes("/aide/gatherer/editions")) {
        const lang = new URL(url, "http://site.test").searchParams.get("lang");
        return Response.json({
          page: 1,
          pages: 1,
          editions: lang === "fr" ? [gathererEdition] : [],
        });
      }
      throw new Error(`requête inattendue ${url}`);
    });
    const steps: AllPrintingsStep[] = [];
    const result = await listAllPrintings(card, { onStep: (step) => steps.push(step) });
    expect(result.gatherer).toBe("ok");
    expect(result.scryfallFailed).toBe(false);
    expect(result.printings.map((p) => p.source)).toEqual(["gatherer", "scryfall"]);
    expect(steps.map((s) => s.source)).toEqual(["scryfall", "gatherer", "gatherer"]);
    expect(steps.at(-1)?.gatherer).toEqual({ lang: "en", page: 1, pages: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("E1: sans l'aide, aucune requête Gatherer", async () => {
    const fetchMock = stubFetch((url) => {
      if (url === "/aide/etat") throw new TypeError("Failed to fetch");
      if (url.includes("api.scryfall.com"))
        return Response.json({ data: [scryfallCard], total_cards: 1 });
      throw new Error(`requête inattendue ${url}`);
    });
    const result = await listAllPrintings(card);
    expect(result.gatherer).toBe("no-aide");
    expect(result.printings).toHaveLength(1);
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).not.toContain(
      expect.stringContaining("/aide/gatherer/editions"),
    );
  });

  it("E4: panne Gatherer garde Scryfall ; carte absente donne unknown", async () => {
    stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com"))
        return Response.json({ data: [scryfallCard], total_cards: 1 });
      return new Response("panne", { status: 503 });
    });
    const down = await listAllPrintings(card);
    expect(down.gatherer).toBe("down");
    expect(down.printings.map((p) => p.source)).toEqual(["scryfall"]);

    stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com"))
        return Response.json({ data: [scryfallCard], total_cards: 1 });
      return new Response("absente", { status: 404 });
    });
    const unknown = await listAllPrintings(card);
    expect(unknown.gatherer).toBe("unknown");
    expect(unknown.printings).toHaveLength(1);
  });

  it("E5: panne Scryfall n'empêche pas Gatherer", async () => {
    stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com")) return new Response("panne", { status: 503 });
      if (url.includes("/aide/gatherer/editions")) {
        const lang = new URL(url, "http://site.test").searchParams.get("lang");
        return Response.json({
          page: 1,
          pages: 1,
          editions: lang === "fr" ? [gathererEdition] : [],
        });
      }
      throw new Error(`requête inattendue ${url}`);
    });
    const result = await listAllPrintings(card);
    expect(result.scryfallFailed).toBe(true);
    expect(result.gatherer).toBe("ok");
    expect(result.printings.map((p) => p.source)).toEqual(["gatherer"]);
  });

  it("« Réessayer » Gatherer seul ne relance pas Scryfall", async () => {
    const fetchMock = stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("/aide/gatherer/editions")) {
        const lang = new URL(url, "http://site.test").searchParams.get("lang");
        return Response.json({
          page: 1,
          pages: 1,
          editions: lang === "fr" ? [gathererEdition] : [],
        });
      }
      throw new Error(`requête inattendue ${url}`);
    });
    const result = await listAllPrintings(card, {
      only: "gatherer",
      basePrintings: [
        {
          card,
          source: "scryfall",
          setName: "Commander Masters",
          releasedAt: "",
          fullArt: false,
          foil: false,
          highRes: true,
        },
      ],
    });
    expect(result.printings.map((p) => p.source)).toEqual(["gatherer", "scryfall"]);
    expect(
      fetchMock.mock.calls.map((c) => String(c[0])).some((url) => url.includes("api.scryfall.com")),
    ).toBe(false);
  });

  it("E4: « Réessayer » après une panne au milieu ne double aucune édition", async () => {
    let down = true;
    const seen: number[] = [];
    stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com"))
        return Response.json({ data: [scryfallCard], total_cards: 1 });
      const lang = new URL(url, "http://site.test").searchParams.get("lang");
      if (lang === "en" && down) return new Response("panne", { status: 502 });
      return Response.json({ page: 1, pages: 1, editions: lang === "fr" ? [gathererEdition] : [] });
    });
    const first = await listAllPrintings(card);
    expect(first.gatherer).toBe("down");
    expect(first.printings.map((p) => p.source)).toEqual(["gatherer", "scryfall"]);
    down = false;
    const second = await listAllPrintings(card, {
      only: "gatherer",
      basePrintings: first.printings,
      onStep: ({ printings }) => seen.push(printings.length),
    });
    expect(second.printings).toHaveLength(2);
    expect(seen).toEqual([2, 2]);
  });

  it("E3: la barre avance sur les deux sources sans jamais reculer", async () => {
    stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com"))
        return Response.json({ data: [scryfallCard], total_cards: 1 });
      const page = Number(new URL(url, "http://site.test").searchParams.get("page"));
      return Response.json({ page, pages: 2, editions: [{ ...gathererEdition, id: url }] });
    });
    const progress: (number | undefined)[] = [];
    await listAllPrintings(card, { onStep: (step) => progress.push(step.progress) });
    expect(progress).toEqual([0.5, 0.625, 0.75, 0.875, 1]);
  });

  it("E4: des pages lisibles mais sans cette carte valent une carte absente", async () => {
    stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com"))
        return Response.json({ data: [scryfallCard], total_cards: 1 });
      return Response.json({ page: 1, pages: 1, editions: [] });
    });
    expect((await listAllPrintings(card)).gatherer).toBe("unknown");
  });

  it("un arrêt entre les deux sources ne rend jamais une liste incomplète", async () => {
    const controller = new AbortController();
    stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com"))
        return Response.json({ data: [scryfallCard], total_cards: 1 });
      throw new Error(`requête inattendue ${url}`);
    });
    const search = listAllPrintings(card, {
      signal: controller.signal,
      onStep: () => controller.abort(),
    });
    await expect(search).rejects.toThrow();
  });

  it("la langue passe avant la source : tout le français, puis tout l'anglais, par date", async () => {
    stubFetch((url) => {
      if (url === "/aide/etat") return Response.json({ version: 1 });
      if (url.includes("api.scryfall.com"))
        return Response.json({
          data: [
            { ...scryfallCard, id: "s-en-2024", released_at: "2024-01-01" },
            { ...scryfallCard, id: "s-fr-2020", lang: "fr", released_at: "2020-01-01" },
          ],
          total_cards: 2,
        });
      const lang = new URL(url, "http://site.test").searchParams.get("lang");
      const edition = (id: string, releasedAt: string) => ({
        ...gathererEdition,
        id,
        lang,
        releasedAt,
      });
      return Response.json({
        page: 1,
        pages: 1,
        editions:
          lang === "fr"
            ? [edition("fr-2022", "2022-01-01"), edition("fr-2010", "2010-01-01")]
            : [edition("en-2025", "2025-01-01")],
      });
    });
    const { printings } = await listAllPrintings(card);
    expect(printings.map((printing) => printing.card.id)).toEqual([
      "gatherer:fr-2022",
      "s-fr-2020",
      "gatherer:fr-2010",
      "gatherer:en-2025",
      "s-en-2024",
    ]);
  });
});
