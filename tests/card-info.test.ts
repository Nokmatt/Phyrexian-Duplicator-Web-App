import { describe, expect, it, vi } from "vitest";
import { findInfo, lacksInfo } from "../src/adapters/card-info.ts";
import type { Card } from "../src/domain/card.ts";

const card = (name: string, oracleId?: string): Card => ({
  id: name,
  name,
  set: "cmm",
  number: "1",
  lang: "fr",
  faces: [],
  ...(oracleId ? { oracleId } : {}),
});
const raw = (name: string, oracleId: string, typeLine: string) => ({
  id: oracleId,
  oracle_id: oracleId,
  name,
  set: "cmm",
  collector_number: "1",
  lang: "en",
  type_line: typeLine,
  image_uris: {
    normal: "https://cards.scryfall.io/normal/a.jpg",
    png: "https://cards.scryfall.io/png/a.png",
  },
});

const SCRYFALL_PNG = "https://cards.scryfall.io/png/a.png";

describe("informations manquantes d'un ancien deck", () => {
  it("lit chaque carte une fois, par son identifiant ou à défaut par son nom", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({
        data: [raw("Sol Ring", "o1", "Artifact"), raw("Opt", "o2", "Instant")],
        not_found: [],
      }),
    );
    const complete = await findInfo(
      [card("Sol Ring", "o1"), card("Sol Ring", "o1"), card("Opt"), card("Absente")],
      { fetch, wait: async () => {} },
    );
    const { identifiers } = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
    expect(identifiers).toEqual([{ oracle_id: "o1" }, { name: "Opt" }, { name: "Absente" }]);
    expect(complete(card("Sol Ring", "o1")).typeLine).toBe("Artifact");
    expect(complete(card("Opt")).typeLine).toBe("Instant");
    expect(complete(card("Absente")).typeLine).toBeUndefined();
  });

  it("lit la netteté et les coûts de l'image choisie, par son identifiant, sans la changer", async () => {
    const face = { name: "Anneau solaire", previewUrl: "p", originalUrl: SCRYFALL_PNG };
    const old: Card = { ...card("Sol Ring", "o1"), id: "tirage-fr", faces: [face] };
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({
        data: [
          {
            ...raw("Sol Ring", "o1", "Artifact"),
            id: "tirage-fr",
            image_status: "lowres",
            mana_cost: "{1}",
          },
        ],
      }),
    );
    const complete = await findInfo([old], { fetch, wait: async () => {} });
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)).identifiers).toEqual([
      { id: "tirage-fr" },
    ]);
    const completed = complete(old);
    expect(completed).toMatchObject({
      id: "tirage-fr",
      lang: "fr",
      lowRes: true,
      typeLine: "Artifact",
    });
    expect(completed.faces[0]).toMatchObject(face);
    expect(completed.faces[0]?.parts?.[0]?.manaCost).toBe("{1}");
    // Plus rien ne manque : la prochaine ouverture ne demande rien.
    expect(lacksInfo(completed)).toBe(false);
    expect(complete(completed)).toBe(completed);
  });

  it("coupe en groupes de 75 et compte l'avancement", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ data: [] }));
    const onProgress = vi.fn();
    await findInfo(
      Array.from({ length: 100 }, (_, index) => card(`Carte ${index}`)),
      { fetch, wait: async () => {}, onProgress },
    );
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onProgress.mock.calls).toEqual([[0.75], [1]]);
  });
});
