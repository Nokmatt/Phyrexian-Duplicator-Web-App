import { describe, expect, it, vi } from "vitest";
import { listPrintings } from "../src/adapters/printings.ts";
import type { Card } from "../src/domain/card.ts";

const images = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${id}.jpg`,
  png: `https://cards.scryfall.io/png/${id}.png`,
});

type RawExtra = Record<string, unknown>;
const raw = (id: string, lang: string, releasedAt: string, extra: RawExtra = {}) => ({
  id,
  name: lang === "fr" ? "Anneau solaire" : "Sol Ring",
  set: "cmm",
  collector_number: "396",
  lang,
  oracle_id: "oracle-1",
  released_at: releasedAt,
  image_status: "highres_scan",
  image_uris: images(id),
  ...extra,
});

const page = (data: unknown[], nextPage?: string) =>
  Response.json(nextPage ? { data, next_page: nextPage } : { data });

/** Faux réseau : une réponse par requête, dans l'ordre. Une requête en trop fait échouer le test. */
function fakeScryfall(...replies: (Response | Error)[]) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    const reply = replies.shift();
    if (!reply) throw new Error("requête inattendue");
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const wait = vi.fn(async (_ms: number) => {});
  const url = (call: number) => new URL(String(fetch.mock.calls[call]?.[0]));
  return { fetch, wait, url };
}

const baseCard: Card = {
  id: "base",
  oracleId: "oracle-1",
  name: "Sol Ring",
  set: "cmm",
  number: "396",
  lang: "en",
  faces: [],
};

describe("listPrintings", () => {
  it("plan 1, normal : le français d'abord, puis le plus récent", async () => {
    const api = fakeScryfall(
      page([
        raw("en-old", "en", "2020-01-01"),
        raw("fr-old", "fr", "2021-01-01"),
        raw("en-new", "en", "2023-01-01"),
        raw("fr-new", "fr", "2022-01-01"),
      ]),
    );
    const printings = await listPrintings(baseCard, api);
    expect(printings.map((p) => p.card.id)).toEqual(["fr-new", "fr-old", "en-new", "en-old"]);
    expect(printings[0]).toMatchObject({
      source: "scryfall",
      setName: "",
      releasedAt: "2022-01-01",
      fullArt: false,
      foil: false,
      highRes: true,
    });
    const params = api.url(0).searchParams;
    expect(api.url(0).pathname).toBe("/cards/search");
    expect(params.get("unique")).toBe("prints");
    expect(params.get("order")).toBe("released");
    expect(params.get("dir")).toBe("desc");
    expect(params.get("include_multilingual")).toBe("true");
    expect(params.get("include_extras")).toBe("true");
    expect(params.get("include_variations")).toBe("true");
    expect(params.get("q")).toBe(
      "oracleid:oracle-1 (lang:fr or lang:en) -is:digital -layout:art_series",
    );
  });

  it("plan 2, limite : deux pages s'ajoutent sans changer l'ordre déjà rendu", async () => {
    const onPage = vi.fn();
    const api = fakeScryfall(
      page(
        [raw("en-2022", "en", "2022-01-01"), raw("fr-2023", "fr", "2023-01-01")],
        "https://api.scryfall.com/cards/search?page=2",
      ),
      page([raw("fr-2021", "fr", "2021-01-01"), raw("en-2024", "en", "2024-01-01")]),
    );
    const printings = await listPrintings(baseCard, { ...api, onPage });
    expect(onPage).toHaveBeenCalledTimes(2);
    const first = onPage.mock.calls[0]?.[0] as { card: { id: string } }[];
    const second = onPage.mock.calls[1]?.[0] as { card: { id: string } }[];
    expect(first.map((p) => p.card.id)).toEqual(["fr-2023", "en-2022"]);
    expect(second.slice(0, first.length)).toEqual(first);
    expect(second.map((p) => p.card.id)).toEqual(["fr-2023", "en-2022", "fr-2021", "en-2024"]);
    expect(printings).toEqual(second);
  });

  it("plan 3, tri : numérique, sans image, art_series et doublon sont exclus", async () => {
    const api = fakeScryfall(
      page([
        raw("digital", "en", "2023-01-01", { digital: true }),
        raw("no-image", "en", "2023-01-01", { image_status: "missing" }),
        raw("art", "en", "2023-01-01", { layout: "art_series" }),
        raw("keep", "fr", "2023-01-01", {
          set_name: "Ensemble",
          full_art: true,
          finishes: ["etched"],
        }),
        raw("keep", "fr", "2023-01-01"),
      ]),
    );
    const printings = await listPrintings(baseCard, api);
    expect(printings.map((p) => p.card.id)).toEqual(["keep"]);
    expect(printings[0]).toMatchObject({ setName: "Ensemble", fullArt: true, foil: true });
  });

  it("plan 4, ancien deck : sans oracleId, la recherche se fait par le nom exact", async () => {
    const { oracleId: _ignored, ...withoutOracle } = baseCard;
    const api = fakeScryfall(page([raw("only", "en", "2023-01-01")]));
    const printings = await listPrintings(withoutOracle, api);
    expect(printings).toHaveLength(1);
    expect(api.url(0).searchParams.get("q")).toBe(
      '!"Sol Ring" (lang:fr or lang:en) -is:digital -layout:art_series',
    );
  });

  it("plan 5, erreur : une panne au milieu rejette, et la première page a déjà été rendue", async () => {
    const onPage = vi.fn();
    const api = fakeScryfall(
      page([raw("first", "fr", "2023-01-01")], "https://api.scryfall.com/cards/search?page=2"),
      new Error("panne"),
    );
    await expect(listPrintings(baseCard, { ...api, onPage })).rejects.toThrow();
    expect(onPage).toHaveBeenCalledTimes(1);
    expect(onPage.mock.calls[0]?.[0]).toHaveLength(1);
  });

  it("plan 6, annulation : un signal annulé arrête la recherche", async () => {
    const controller = new AbortController();
    controller.abort();
    const onPage = vi.fn();
    const api = fakeScryfall(page([raw("never", "en", "2023-01-01")]));
    await expect(
      listPrintings(baseCard, { ...api, signal: controller.signal, onPage }),
    ).rejects.toThrow();
    expect(api.fetch).not.toHaveBeenCalled();
    expect(onPage).not.toHaveBeenCalled();
  });

  it("l'avancement suit le total de Scryfall, et reste inconnu sans total", async () => {
    const parts: (number | undefined)[] = [];
    const onPage = (_printings: unknown, progress?: number) => void parts.push(progress);
    const first = {
      data: [raw("a", "fr", "2023-01-01")],
      total_cards: 2,
      next_page: "https://api.scryfall.com/cards/search?page=2",
    };
    const api = fakeScryfall(
      Response.json(first),
      Response.json({ data: [raw("b", "en", "2022-01-01")], total_cards: 2 }),
    );
    await listPrintings(baseCard, { ...api, onPage });
    await listPrintings(baseCard, {
      ...fakeScryfall(page([raw("a", "fr", "2023-01-01")])),
      onPage,
    });
    expect(parts).toEqual([0.5, 1, undefined]);
  });
});
