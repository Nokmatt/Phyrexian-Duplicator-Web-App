import { describe, expect, it } from "vitest";
import { listCardArts, readArtImage } from "../src/adapters/card-arts.ts";
import { readCardFrame, readFrameSets } from "../src/adapters/frame-sets.ts";
import type { Card } from "../src/domain/card.ts";
import { searchArts } from "../src/domain/card-art.ts";
import { eraOf, searchFrameSets } from "../src/domain/frame-era.ts";

const crop = (id: string) => ({ art_crop: `https://cards.scryfall.io/art_crop/${id}.jpg` });
const card = (more: Partial<Card> = {}): Card => ({
  id: "c1",
  oracleId: "o1",
  name: "Essai",
  set: "abc",
  number: "1",
  lang: "en",
  faces: [
    {
      name: "Essai",
      previewUrl: "https://cards.scryfall.io/normal/c1.jpg",
      originalUrl: "https://cards.scryfall.io/png/c1.png",
    },
  ],
  ...more,
});
const raw = (id: string, more: object = {}) => ({
  id,
  illustration_id: `art-${id}`,
  artist: "Zoé Élan",
  set: "abc",
  set_name: "Extension d'essai",
  collector_number: "7",
  released_at: "2020-01-01",
  image_status: "highres_scan",
  image_uris: crop(id),
  ...more,
});
/** Répond à chaque adresse dans l'ordre, et garde ce qui a été demandé. */
function site(...answers: (object | number)[]) {
  const asked: { url: string; body: unknown }[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const answer = answers.shift() ?? 404;
    return typeof answer === "number"
      ? new Response("{}", { status: answer })
      : Response.json(answer);
  }) as typeof globalThis.fetch;
  return { asked, options: { fetch, wait: async () => undefined } };
}

describe("90 : les illustrations d'une carte", () => {
  it("toutes les pages, une fois chacune, sans image provisoire", async () => {
    const { asked, options } = site(
      {
        data: [
          raw("1"),
          raw("2", { illustration_id: "art-1" }),
          raw("3", { image_status: "placeholder" }),
        ],
        next_page: "https://api.scryfall.com/cards/search?page=2",
        total_cards: 4,
      },
      { data: [raw("4", { image_status: "lowres" })], total_cards: 4 },
    );
    const steps: [number, number][] = [];
    const arts = await listCardArts(card(), 0, {
      ...options,
      onPage: (found, progress) => steps.push([found.length, progress]),
    });
    expect(arts.map(({ id, isSharp }) => [id, isSharp])).toEqual([
      ["art-1", true],
      ["art-4", false],
    ]);
    expect(steps).toEqual([
      [1, 0.75],
      [2, 1],
    ]);
    expect(new URL(asked[0]?.url ?? "").searchParams.get("q")).toBe("oracleid:o1");
    expect(searchArts(arts, "elan")).toHaveLength(2);
    expect(searchArts(arts, "ABC")).toHaveLength(2);
    expect(searchArts(arts, "autre")).toEqual([]);
  });

  it("prend la face demandée, et retrouve une carte par son nom", async () => {
    const faces = [
      { illustration_id: "recto", artist: "A", image_uris: crop("r") },
      { illustration_id: "verso", artist: "B", image_uris: crop("v") },
    ];
    const { asked, options } = site(
      { data: [raw("1", { oracle_id: "o9" })], not_found: [] },
      { data: [raw("1", { image_uris: undefined, card_faces: faces })] },
    );
    const arts = await listCardArts(card({ oracleId: undefined }), 1, options);
    expect(arts).toMatchObject([{ id: "verso", artist: "B" }]);
    expect(asked[0]?.body).toEqual({ identifiers: [{ name: "Essai" }] });
    expect(asked[1]?.url).toContain("o9");
  });

  it("ne demande rien pour une carte inventée, et dit une panne", async () => {
    const none = site();
    expect(await listCardArts(card({ oracleId: "perso:c1" }), 0, none.options)).toEqual([]);
    expect(none.asked).toEqual([]);
    await expect(listCardArts(card(), 0, site(500).options)).rejects.toThrow();
    const [art] = await listCardArts(card(), 0, site({ data: [raw("1")] }).options);
    if (!art) throw new Error("illustration absente");
    await expect(readArtImage(art, site(500).options)).rejects.toThrow();
  });
});

describe("91 : les époques de cadre", () => {
  it("suivent la date de sortie", () => {
    const days = [
      "1993-08-05",
      "1996-06-10",
      "1996-10-08",
      "2003-05-26",
      "2003-07-28",
      "2014-06-06",
      "2014-07-18",
    ];
    expect(days.map(eraOf)).toEqual(["1993", "1993", "1997", "1997", "2003", "2003", "2015"]);
  });

  it("la liste garde les extensions imprimées, la plus récente d'abord", async () => {
    const set = (code: string, released_at: string, more: object = {}) => ({
      code,
      name: `Extension ${code}`,
      released_at,
      set_type: "expansion",
      digital: false,
      card_count: 10,
      ...more,
    });
    const { options } = site({
      data: [
        set("old", "1994-01-01"),
        set("new", "2024-01-01"),
        set("tok", "2024-01-01", { set_type: "token" }),
        set("dig", "2024-01-01", { digital: true }),
        set("nul", "2030-01-01", { card_count: 0 }),
        { code: "bad" },
      ],
    });
    const sets = await readFrameSets(options);
    expect(sets.map(({ code, era }) => [code, era])).toEqual([
      ["NEW", "2015"],
      ["OLD", "1993"],
    ]);
    expect(searchFrameSets(sets, "old").map(({ code }) => code)).toEqual(["OLD"]);
    expect(searchFrameSets(sets, "extension")).toHaveLength(2);
    expect(searchFrameSets(sets, "")).toEqual(sets);
  });

  it("le cadre d'une carte précise, avec des valeurs sûres si Scryfall en ajoute", async () => {
    const frame = {
      frame: "future",
      border_color: "borderless",
      frame_effects: ["showcase"],
      full_art: true,
    };
    expect(await readCardFrame(card(), 0, site({ data: [frame] }).options)).toEqual({
      era: "future",
      border: "borderless",
      effects: ["showcase"],
      isFullArt: true,
    });
    expect(
      await readCardFrame(
        card(),
        0,
        site({ data: [{ frame: "2040", border_color: "pink" }] }).options,
      ),
    ).toEqual({
      era: "2015",
      border: "black",
      effects: [],
      isFullArt: false,
    });
    expect(await readCardFrame(card(), 0, site({ data: [] }).options)).toBeNull();
  });
});
