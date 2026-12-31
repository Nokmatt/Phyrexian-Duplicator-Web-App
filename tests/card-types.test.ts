import { describe, expect, it, vi } from "vitest";
import { findTypes } from "../src/adapters/card-types.ts";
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

describe("types des cartes d'un ancien deck", () => {
  it("lit chaque carte une fois, par son identifiant ou à défaut par son nom", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({
        data: [raw("Sol Ring", "o1", "Artifact"), raw("Opt", "o2", "Instant")],
        not_found: [],
      }),
    );
    const typeOf = await findTypes(
      [card("Sol Ring", "o1"), card("Sol Ring", "o1"), card("Opt"), card("Absente")],
      { fetch, wait: async () => {} },
    );
    const { identifiers } = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
    expect(identifiers).toEqual([{ oracle_id: "o1" }, { name: "Opt" }, { name: "Absente" }]);
    expect(typeOf(card("Sol Ring", "o1"))).toBe("Artifact");
    expect(typeOf(card("Opt"))).toBe("Instant");
    expect(typeOf(card("Absente"))).toBeUndefined();
  });

  it("coupe en groupes de 75 et compte l'avancement", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ data: [] }));
    const onProgress = vi.fn();
    await findTypes(
      Array.from({ length: 100 }, (_, index) => card(`Carte ${index}`)),
      { fetch, wait: async () => {}, onProgress },
    );
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onProgress.mock.calls).toEqual([[0.75], [1]]);
  });
});
