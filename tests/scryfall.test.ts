import { describe, expect, it, vi } from "vitest";
import { createClient, findCards, type SearchStep } from "../src/adapters/scryfall.ts";

const images = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${id}.jpg`,
  png: `https://cards.scryfall.io/png/${id}.png`,
});
const rawCard = (name: string, extra: object = { image_uris: images(name) }) => ({
  id: `id-${name}`,
  name,
  set: "cmm",
  collector_number: "396",
  lang: "en",
  ...extra,
});
const DELVER = "Delver of Secrets // Insectile Aberration";
const delver = rawCard(DELVER, {
  card_faces: [
    { name: "Delver of Secrets", mana_cost: "{U}", image_uris: images("front") },
    { name: "Insectile Aberration", mana_cost: "", image_uris: images("back") },
  ],
});
const list = (...data: unknown[]) => Response.json({ data, not_found: [] });
const status = (code: number) => new Response("{}", { status: code });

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
  const identifiers = (call: number): Record<string, string>[] =>
    JSON.parse(String(fetch.mock.calls[call]?.[1]?.body)).identifiers;
  const sentNames = (call: number): string[] =>
    identifiers(call).map((identifier) => identifier.name as string);
  return {
    fetch,
    wait,
    url,
    identifiers,
    sentNames,
    waits: () => wait.mock.calls.map(([ms]) => ms),
  };
}

describe("findCards", () => {
  it("l'avancement monte à chaque étape, ne recule jamais et finit à 1", async () => {
    const names = Array.from({ length: 90 }, (_, index) => `Card ${index}`);
    const cards = names.map((name) => rawCard(name, { oracle_id: name, image_uris: images(name) }));
    const api = fakeScryfall(
      list(...cards.slice(0, 75)),
      list(...cards.slice(75, 88)),
      ...Array.from({ length: 9 }, () => list()),
      // Deux cartes introuvables : une recherche par nom chacune.
      list(),
      list(),
    );
    const seen: number[] = [];
    const { results } = await findCards(
      names.map((name) => ({ name })),
      { ...api, onProgress: (progress) => seen.push(progress) },
    );
    expect(results.filter(({ card }) => card)).toHaveLength(88);
    expect(seen.length).toBeGreaterThanOrEqual(12);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(seen[0]).toBeGreaterThan(0);
    expect(seen.at(-2)).toBeLessThan(1);
    expect(seen.at(-1)).toBe(1);
  });

  it("nom alternatif : le visuel qui le porte est trouvé et gardé, sans passer au français", async () => {
    const boots = rawCard("Swiftfoot Boots", {
      set: "sld",
      collector_number: "2096",
      flavor_name: "Air Shoes",
      oracle_id: "boots",
      image_uris: images("shoes"),
    });
    const api = fakeScryfall(list(), list(boots));
    const { results } = await findCards([{ name: "air shoes" }], api);
    expect(results[0]?.card).toMatchObject({ name: "Swiftfoot Boots", set: "sld", lang: "en" });
    expect(results[0]?.fallback).toBe(false);
  });

  it("nom alternatif : par extension seule, par numéro, et sur une double face", async () => {
    const boots = rawCard("Swiftfoot Boots", {
      set: "sld",
      collector_number: "2096",
      flavor_name: "Air Shoes",
      image_uris: images("shoes"),
    });
    const bySet = await findCards(
      [{ name: "Air Shoes", set: "SLD" }],
      fakeScryfall(list(), list(boots)),
    );
    expect(bySet.results[0]).toMatchObject({ card: { number: "2096" }, fallback: false });
    const byNumber = await findCards(
      [{ name: "Air Shoes", set: "sld", number: "2096" }],
      fakeScryfall(list(boots)),
    );
    expect(byNumber.results[0]).toMatchObject({ card: { number: "2096" }, fallback: false });
    const twoFaces = rawCard(DELVER, {
      card_faces: [
        { name: "Delver of Secrets", flavor_name: "Bruce", image_uris: images("a") },
        { name: "Insectile Aberration", flavor_name: "The Hulk", image_uris: images("b") },
      ],
    });
    for (const name of ["Bruce", "Bruce // The Hulk"]) {
      const { results } = await findCards([{ name }], fakeScryfall(list(), list(twoFaces)));
      expect(results[0]?.card?.name).toBe(DELVER);
    }
  });

  it("nom alternatif : rendu dès le premier paquet, il n'est pas remplacé par le français", async () => {
    const boots = rawCard("Swiftfoot Boots", {
      flavor_name: "Air Shoes",
      oracle_id: "boots",
      image_uris: images("shoes"),
    });
    const french = rawCard("Swiftfoot Boots", {
      id: "fr",
      lang: "fr",
      oracle_id: "boots",
      image_uris: images("fr"),
    });
    const api = fakeScryfall(list(boots), list(french));
    const { results } = await findCards([{ name: "Air Shoes" }, { name: "Swiftfoot Boots" }], api);
    expect(results.map(({ card }) => card?.id)).toEqual(["id-Swiftfoot Boots", "fr"]);
  });

  it("nom alternatif d'une face : une seule recherche pour toutes les cartes manquantes", async () => {
    const colossus = rawCard("Darksteel Colossus // Darksteel Colossus", {
      card_faces: ["a", "b"].map((id) => ({
        name: "Darksteel Colossus",
        flavor_name: "Optimus Prime",
        image_uris: images(id),
      })),
    });
    const api = fakeScryfall(list(), list(), list(), list(colossus));
    const { results } = await findCards([{ name: "Optimus Prime" }, { name: "Inconnue" }], api);
    expect(results[0]?.card?.faces).toHaveLength(2);
    expect(results[1]?.card).toBeNull();
    expect(api.fetch).toHaveBeenCalledTimes(4);
  });

  it("nom alternatif d'une face : une panne garde les cartes déjà trouvées", async () => {
    const api = fakeScryfall(list(rawCard("Sol Ring")), list(), new Error("panne"));
    const { results } = await findCards([{ name: "Sol Ring" }, { name: "Inconnue" }], api);
    expect(results.map(({ card }) => card?.name ?? null)).toEqual(["Sol Ring", null]);
  });

  it("nom alternatif : l'anglais passe avant le japonais", async () => {
    const godzilla = (id: string, lang: string) =>
      rawCard("Zilortha, Strength Incarnate", {
        id,
        lang,
        flavor_name: "Godzilla, King of the Monsters",
        image_uris: images(id),
      });
    const api = fakeScryfall(list(), list(godzilla("ja", "ja"), godzilla("en", "en")));
    const { results } = await findCards([{ name: "Godzilla, King of the Monsters" }], api);
    expect(results[0]?.card?.id).toBe("en");
  });

  it("nom alternatif : une vraie carte du même nom passe avant", async () => {
    const other = rawCard("Autre", { flavor_name: "Sol Ring", image_uris: images("other") });
    const real = rawCard("Sol Ring", { image_uris: images("real") });
    const { results } = await findCards(
      [{ name: "Sol Ring" }],
      fakeScryfall(list(), list(other, real)),
    );
    expect(results[0]?.card?.name).toBe("Sol Ring");
  });

  it("l'avancement compte les pages d'une recherche longue", async () => {
    const forest = rawCard("Forest", { oracle_id: "forest", image_uris: images("forest") });
    const next = "https://api.scryfall.com/cards/search?page=2";
    const page = (nextPage?: string) =>
      Response.json({
        data: [forest],
        total_cards: 3,
        ...(nextPage ? { next_page: nextPage } : {}),
      });
    const seen: number[] = [];
    await findCards([{ name: "Forest" }], {
      ...fakeScryfall(list(forest), page(next), page(next), page()),
      onProgress: (value) => seen.push(value),
    });
    expect(seen.length).toBeGreaterThanOrEqual(4);
    expect(new Set(seen.slice(0, 4)).size).toBe(4);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it("chaque étape s'annonce avant sa requête, avec sa position et ses cartes", async () => {
    const forest = rawCard("Forest", { oracle_id: "forest", image_uris: images("forest") });
    const french = (nextPage?: string) =>
      Response.json({ data: [forest], total_cards: 300, ...(nextPage && { next_page: nextPage }) });
    const seen: SearchStep[] = [];
    const next = "https://api.scryfall.com/cards/search?page=2";
    await findCards([{ name: "Forest" }, { name: "Inconnue" }], {
      ...fakeScryfall(list(forest), status(429), french(next), french(), list(), list()),
      onStep: (step) => seen.push(step),
    });
    const one = { from: 1, to: 1, total: 1 };
    expect(seen).toEqual([
      { kind: "lookup", from: 1, to: 2, total: 2, names: ["Forest", "Inconnue"] },
      { kind: "french", ...one, names: ["Forest"] },
      { kind: "pause", seconds: 30 },
      { kind: "french", ...one, names: ["Forest"], page: { number: 2, total: 2 } },
      { kind: "name", ...one, names: ["Inconnue"] },
      { kind: "flavor", ...one, names: ["Inconnue"] },
    ]);
  });

  it("une panne n'annonce jamais une recherche finie", async () => {
    const seen: number[] = [];
    const api = fakeScryfall(new Error("panne"));
    await expect(
      findCards([{ name: "Sol Ring" }], { ...api, onProgress: (value) => seen.push(value) }),
    ).rejects.toThrow();
    expect(seen).not.toContain(1);
  });

  it("plan 1, normal : Sol Ring a 1 face et Delver of Secrets en a 2", async () => {
    const api = fakeScryfall(
      list(rawCard("Sol Ring", { mana_cost: "{1}", image_uris: images("Sol Ring") }), delver),
    );
    const { results } = await findCards([{ name: "Sol Ring" }, { name: DELVER }], api);

    expect(results.map((r) => r.card?.name ?? null)).toEqual(["Sol Ring", DELVER]);
    expect(results[0]?.fallback).toBe(false);
    expect(results[0]?.card).toEqual({
      id: "id-Sol Ring",
      name: "Sol Ring",
      set: "cmm",
      number: "396",
      lang: "en",
      lowRes: false,
      faces: [
        {
          name: "Sol Ring",
          previewUrl: "https://cards.scryfall.io/normal/Sol Ring.jpg",
          originalUrl: "https://cards.scryfall.io/png/Sol Ring.png",
          parts: [{ name: "Sol Ring", manaCost: "{1}" }],
        },
      ],
    });
    expect(results[1]?.card?.faces).toEqual([
      {
        name: "Delver of Secrets",
        previewUrl: images("front").normal,
        originalUrl: images("front").png,
        parts: [{ name: "Delver of Secrets", manaCost: "{U}" }],
      },
      {
        name: "Insectile Aberration",
        previewUrl: images("back").normal,
        originalUrl: images("back").png,
        parts: [{ name: "Insectile Aberration", manaCost: "" }],
      },
    ]);
  });

  it("coût de mana : terrain, donnée absente ou mal écrite, et carte scindée", async () => {
    const image_uris = images("x");
    const fire = [
      { name: "Fire", mana_cost: "{1}{R}" },
      { name: "Ice", mana_cost: "{1}{U}" },
    ];
    const api = fakeScryfall(
      list(
        rawCard("High Market", { mana_cost: "", image_uris }),
        rawCard("Island", { image_uris }),
        rawCard("Opt", { mana_cost: "<b>U</b>", image_uris }),
        rawCard("Fire // Ice", { mana_cost: "{1}{R} // {1}{U}", image_uris, card_faces: fire }),
      ),
    );
    const names = ["High Market", "Island", "Opt", "Fire // Ice"];
    const { results } = await findCards(
      names.map((name) => ({ name })),
      api,
    );
    expect(results.map((r) => r.card?.faces.map((face) => face.parts))).toEqual([
      [[{ name: "High Market", manaCost: "" }]],
      [[{ name: "Island" }]],
      [[{ name: "Opt" }]],
      [
        [
          { name: "Fire", manaCost: "{1}{R}" },
          { name: "Ice", manaCost: "{1}{U}" },
        ],
      ],
    ]);
  });

  it("E1 : une ligne avec extension et numéro demande ce tirage exact", async () => {
    const api = fakeScryfall(
      list(
        rawCard("Sol Ring", { set: "cmm", collector_number: "396", image_uris: images("cmm-396") }),
      ),
    );
    const { results } = await findCards([{ name: "Sol Ring", set: "cmm", number: "396" }], api);

    expect(api.identifiers(0)).toEqual([{ set: "cmm", collector_number: "396" }]);
    expect(results[0]?.card).toMatchObject({ set: "cmm", number: "396" });
    expect(results[0]?.card?.faces[0]?.previewUrl).toBe(images("cmm-396").normal);
    expect(results[0]?.fallback).toBe(false);
  });

  it("E2 : deux éditions de Sol Ring donnent deux images différentes", async () => {
    const api = fakeScryfall(
      list(
        rawCard("Sol Ring", { set: "cmm", collector_number: "396", image_uris: images("a") }),
        rawCard("Sol Ring", { set: "2xm", collector_number: "1", image_uris: images("b") }),
      ),
    );
    const { results } = await findCards(
      [
        { name: "Sol Ring", set: "2xm", number: "1" },
        { name: "Sol Ring", set: "cmm", number: "396" },
      ],
      api,
    );

    expect(results.map((r) => r.card?.faces[0]?.previewUrl)).toEqual([
      images("b").normal,
      images("a").normal,
    ]);
  });

  it("plan 2, limite : 76 noms donnent 2 paquets et une attente entre les deux", async () => {
    const requests = Array.from({ length: 76 }, (_, index) => ({ name: `Card ${index}` }));
    const cards = requests.map(({ name }) => rawCard(name));
    const api = fakeScryfall(list(...cards.slice(0, 75)), list(...cards.slice(75)));
    const { results } = await findCards(requests, api);

    expect(api.fetch).toHaveBeenCalledTimes(2);
    expect([api.sentNames(0).length, api.sentNames(1).length]).toEqual([75, 1]);
    expect(api.waits()).toEqual([550]);
    expect(results.every((r) => r.card !== null)).toBe(true);
  });

  it("plan 2, limite : 100 cartes donnent 2 paquets puis 10 recherches françaises de 10", async () => {
    const requests = Array.from({ length: 100 }, (_, index) => ({ name: `Card ${index}` }));
    const en = requests.map(({ name }, index) =>
      rawCard(name, { oracle_id: `o${index}`, image_uris: images(`en-${index}`) }),
    );
    const replies: Response[] = [list(...en.slice(0, 75)), list(...en.slice(75))];
    for (let start = 0; start < 100; start += 10) {
      replies.push(
        list(
          ...en.slice(start, start + 10).map((_card, offset) =>
            rawCard(`Card ${start + offset}`, {
              oracle_id: `o${start + offset}`,
              lang: "fr",
              image_uris: images(`fr-${start + offset}`),
            }),
          ),
        ),
      );
    }
    const api = fakeScryfall(...replies);
    const { results } = await findCards(requests, api);

    expect(api.fetch).toHaveBeenCalledTimes(12);
    expect(api.waits()).toEqual(Array.from({ length: 11 }, () => 550));
    expect(results.every((r) => r.card?.lang === "fr")).toBe(true);
  });

  it("plan 3, repli : Anneau solaire, absent du paquet, est trouvé par la recherche", async () => {
    const api = fakeScryfall(
      Response.json({ data: [], not_found: [{ name: "Anneau solaire" }] }),
      // La recherche rend la version anglaise, dont printed_name est le nom français demandé.
      list(
        rawCard("Sol Ring", { printed_name: "Anneau solaire", image_uris: images("sol") }),
        rawCard("Autre"),
      ),
    );
    const { results } = await findCards([{ name: "Anneau solaire" }], api);

    expect(results[0]?.card?.name).toBe("Sol Ring");
    expect(results[0]?.fallback).toBe(false);
    expect(api.url(1).pathname).toBe("/cards/search");
    expect(api.url(1).searchParams.get("include_multilingual")).toBe("true");
    expect(api.url(1).searchParams.get("q")).toBe('!"Anneau solaire" lang:any -is:digital');
    expect(api.url(1).searchParams.get("unique")).toBe("prints");
    expect(api.waits()).toEqual([550]);
  });

  it("E3 : sans édition, la version française du même oracle remplace l'anglaise", async () => {
    const api = fakeScryfall(
      list(rawCard("Sol Ring", { oracle_id: "o1", image_uris: images("en") })),
      list(rawCard("Anneau solaire", { oracle_id: "o1", lang: "fr", image_uris: images("fr") })),
    );
    const { results } = await findCards([{ name: "Sol Ring" }], api);

    expect(results[0]?.card).toMatchObject({ lang: "fr", name: "Anneau solaire" });
    expect(api.url(1).searchParams.get("unique")).toBe("prints");
    expect(api.url(1).searchParams.get("include_multilingual")).toBe("true");
    expect(api.url(1).searchParams.get("q")).toContain('oracle_id:"o1"');
    expect(api.url(1).searchParams.get("q")).toContain("lang:fr");
  });

  it("E3 : image française absente, la version anglaise est gardée", async () => {
    const api = fakeScryfall(
      list(rawCard("Sol Ring", { oracle_id: "o1", image_uris: images("en") })),
      list(
        rawCard("Anneau solaire", {
          oracle_id: "o1",
          lang: "fr",
          image_status: "missing",
          image_uris: images("fr"),
        }),
      ),
    );
    const { results } = await findCards([{ name: "Sol Ring" }], api);

    expect(results[0]?.card).toMatchObject({ lang: "en" });
  });

  it("E3 : une version française d'une autre édition ne remplace pas un tirage demandé", async () => {
    const api = fakeScryfall(
      list(
        rawCard("Sol Ring", { set: "cmm", collector_number: "396", image_uris: images("exact") }),
      ),
    );
    const { results } = await findCards([{ name: "Sol Ring", set: "cmm", number: "396" }], api);

    expect(api.fetch).toHaveBeenCalledTimes(1);
    expect(results[0]?.card?.faces[0]?.previewUrl).toBe(images("exact").normal);
  });

  it("E3 : la recherche française suit next_page", async () => {
    const api = fakeScryfall(
      list(
        rawCard("Sol Ring", { oracle_id: "o1", image_uris: images("en1") }),
        rawCard("Island", { oracle_id: "o2", image_uris: images("en2") }),
      ),
      Response.json({
        data: [
          rawCard("Anneau solaire", { oracle_id: "o1", lang: "fr", image_uris: images("fr1") }),
        ],
        next_page: "https://api.scryfall.com/cards/search?page=2",
      }),
      list(rawCard("Île", { oracle_id: "o2", lang: "fr", image_uris: images("fr2") })),
    );
    const { results } = await findCards([{ name: "Sol Ring" }, { name: "Island" }], api);

    expect(api.fetch).toHaveBeenCalledTimes(3);
    expect(api.url(2).href).toBe("https://api.scryfall.com/cards/search?page=2");
    expect(results.map((r) => r.card?.lang)).toEqual(["fr", "fr"]);
  });

  it("E4 : édition inconnue, la carte est trouvée par son nom et marquée repli", async () => {
    const api = fakeScryfall(list(), list(rawCard("Sol Ring")));
    const { results } = await findCards([{ name: "Sol Ring", set: "zzz", number: "999" }], api);

    expect(results[0]?.card?.name).toBe("Sol Ring");
    expect(results[0]?.fallback).toBe(true);
    expect(api.identifiers(0)).toEqual([{ set: "zzz", collector_number: "999" }]);
  });

  it("C1 : Strip Mine n'est pas introuvable quand le paquet ne rend que du numérique", async () => {
    const digital = rawCard("Strip Mine", { digital: true, image_uris: images("digital") });
    const printed = rawCard("Strip Mine", { image_uris: images("printed") });
    const api = fakeScryfall(list(digital), list(digital, printed));
    const { results } = await findCards([{ name: "Strip Mine" }], api);

    expect(results[0]?.card?.faces[0]?.previewUrl).toBe(images("printed").normal);
    expect(results[0]?.fallback).toBe(false);
    expect(api.url(1).searchParams.get("unique")).toBe("prints");
    expect(api.url(1).searchParams.get("q")).toBe('!"Strip Mine" lang:any -is:digital');
  });

  it("C2 : extension seule demande { name, set } et trouve la carte dans cette extension", async () => {
    const api = fakeScryfall(
      list(rawCard("Sol Ring", { set: "cmm", collector_number: "396", image_uris: images("cmm") })),
    );
    const { results } = await findCards([{ name: "Sol Ring", set: "cmm" }], api);

    expect(api.identifiers(0)).toEqual([{ name: "Sol Ring", set: "cmm" }]);
    expect(api.fetch).toHaveBeenCalledTimes(1);
    expect(results[0]?.fallback).toBe(false);
    expect(results[0]?.card?.set).toBe("cmm");
  });

  it("C2 : extension seule absente, la carte est trouvée par son nom et marquée repli", async () => {
    const api = fakeScryfall(list(), list(rawCard("Sol Ring", { image_uris: images("any") })));
    const { results } = await findCards([{ name: "Sol Ring", set: "zzz" }], api);

    expect(api.identifiers(0)).toEqual([{ name: "Sol Ring", set: "zzz" }]);
    expect(results[0]?.card?.name).toBe("Sol Ring");
    expect(results[0]?.fallback).toBe(true);
  });

  it("C2 : une version française d'une autre extension ne remplace pas l'extension demandée", async () => {
    const api = fakeScryfall(
      list(
        rawCard("Sol Ring", { set: "cmm", collector_number: "396", image_uris: images("cmm") }),
        rawCard("Anneau solaire", {
          set: "2xm",
          collector_number: "1",
          lang: "fr",
          image_uris: images("fr-2xm"),
        }),
      ),
    );
    const { results } = await findCards([{ name: "Sol Ring", set: "cmm" }], api);

    expect(api.fetch).toHaveBeenCalledTimes(1);
    expect(results[0]?.card?.faces[0]?.previewUrl).toBe(images("cmm").normal);
  });

  it("C3 : un tirage au nom différent n'est jamais affiché, la carte est cherchée par son nom", async () => {
    const api = fakeScryfall(
      list(
        rawCard("The Prismatic Piper", {
          set: "cmm",
          collector_number: "1",
          image_uris: images("piper"),
        }),
      ),
      list(
        rawCard("Lightning Bolt", {
          set: "m10",
          collector_number: "149",
          image_uris: images("bolt"),
        }),
      ),
    );
    const { results } = await findCards([{ name: "Lightning Bolt", set: "cmm", number: "1" }], api);

    expect(results[0]?.card?.name).toBe("Lightning Bolt");
    expect(results[0]?.fallback).toBe(true);
  });

  it("C3 : le nom français (printed_name) accepté sans tenir compte des accents", async () => {
    const api = fakeScryfall(
      list(
        rawCard("Lightning Bolt", {
          set: "cmm",
          collector_number: "1",
          lang: "fr",
          printed_name: "Éclair",
          image_uris: images("eclair"),
        }),
      ),
    );
    const { results } = await findCards([{ name: "Éclair", set: "cmm", number: "1" }], api);

    expect(results[0]?.fallback).toBe(false);
    expect(results[0]?.card?.faces[0]?.previewUrl).toBe(images("eclair").normal);
  });

  it("P1 : même extension et numéro, deux noms → la seconde n'hérite pas du tirage de la première", async () => {
    const api = fakeScryfall(
      list(
        rawCard("The Prismatic Piper", {
          set: "cmm",
          collector_number: "1",
          image_uris: images("piper"),
        }),
      ),
      list(
        rawCard("Lightning Bolt", {
          set: "m10",
          collector_number: "149",
          image_uris: images("bolt"),
        }),
      ),
    );
    const { results } = await findCards(
      [
        { name: "The Prismatic Piper", set: "cmm", number: "1" },
        { name: "Lightning Bolt", set: "cmm", number: "1" },
      ],
      api,
    );

    expect(results[0]?.card?.name).toBe("The Prismatic Piper");
    expect(results[0]?.fallback).toBe(false);
    expect(results[1]?.card?.name).toBe("Lightning Bolt");
    expect(results[1]?.fallback).toBe(true);
    expect(api.fetch).toHaveBeenCalledTimes(2);
  });

  it("P2 : le repli par nom saute un candidat au nom différent", async () => {
    const api = fakeScryfall(list(), list(rawCard("Autre Carte"), rawCard("Sol Ring")));
    const { results } = await findCards([{ name: "Sol Ring", set: "zzz", number: "999" }], api);

    expect(results[0]?.card?.name).toBe("Sol Ring");
    expect(results[0]?.fallback).toBe(true);
  });

  it("noms français : le nom d'une face est accepté (double face, split, aventure)", async () => {
    // Formes réelles de Scryfall : le nom français est sur les faces, jamais sur la carte.
    const split = rawCard("Fire // Ice", {
      lang: "fr",
      image_uris: images("feu"),
      card_faces: [
        { name: "Fire", printed_name: "Feu" },
        { name: "Ice", printed_name: "Glace" },
      ],
    });
    const adventure = rawCard("Brazen Borrower // Petty Theft", {
      lang: "fr",
      image_uris: images("emprunteur"),
      card_faces: [
        { name: "Brazen Borrower", printed_name: "Emprunteur intrépide" },
        { name: "Petty Theft" },
      ],
    });
    const doubleFaced = rawCard("Bala Ged Recovery // Bala Ged Sanctuary", {
      lang: "fr",
      card_faces: [
        {
          name: "Bala Ged Recovery",
          printed_name: "Récupération de Bala Ged",
          image_uris: images("recuperation"),
        },
        {
          name: "Bala Ged Sanctuary",
          printed_name: "Sanctuaire de Bala Ged",
          image_uris: images("sanctuaire"),
        },
      ],
    });
    const api = fakeScryfall(list(), list(split), list(adventure), list(doubleFaced));
    const { results } = await findCards(
      [
        { name: "Feu // Glace" },
        { name: "Emprunteur intrépide" },
        { name: "Récupération de Bala Ged" },
      ],
      api,
    );

    expect(results.map((r) => r.card?.name)).toEqual([
      "Fire // Ice",
      "Brazen Borrower // Petty Theft",
      "Bala Ged Recovery // Bala Ged Sanctuary",
    ]);
  });

  it("noms français : œ et oe, apostrophe droite et courbe sont équivalents", async () => {
    const fr = (name: string, printed_name: string) =>
      rawCard(name, { lang: "fr", printed_name, image_uris: images(name) });
    const api = fakeScryfall(
      list(),
      list(fr("Heart of Kiran", "Cœur de Kiran")),
      list(fr("Carte en français", "L'Épreuve")),
    );
    const { results } = await findCards([{ name: "Coeur de Kiran" }, { name: "L’Épreuve" }], api);

    expect(results.map((r) => r.card?.name)).toEqual(["Heart of Kiran", "Carte en français"]);
  });

  it("nom français avec extension et numéro : le tirage demandé est gardé, avec une seule recherche de sa version française", async () => {
    const asked = rawCard("Sol Ring", {
      oracle_id: "o1",
      collector_number: "703",
      image_uris: images("cmm-703"),
    });
    const found = rawCard("Sol Ring", {
      oracle_id: "o1",
      lang: "fr",
      set: "trc",
      printed_name: "Anneau solaire",
      image_uris: images("trc"),
    });
    const api = fakeScryfall(list(asked), list(found), status(404));
    const { results } = await findCards(
      [{ name: "Anneau solaire", set: "cmm", number: "703" }],
      api,
    );

    expect(results[0]?.card?.faces[0]?.previewUrl).toBe(images("cmm-703").normal);
    expect(results[0]?.fallback).toBe(false);
    expect(api.fetch).toHaveBeenCalledTimes(3);
  });

  it("repli : une carte dont seule la deuxième face porte le nom passe après la vraie carte", async () => {
    // Cas réel : « Emeritus of Conflict // Lightning Bolt » sort avant « Lightning Bolt ».
    const emeritus = rawCard("Emeritus of Conflict // Lightning Bolt", {
      image_uris: images("emeritus"),
      card_faces: [{ name: "Emeritus of Conflict" }, { name: "Lightning Bolt" }],
    });
    const request = { name: "Lightning Bolt", set: "zzz", number: "1" };
    const both = fakeScryfall(list(), list(emeritus, rawCard("Lightning Bolt")));
    expect((await findCards([request], both)).results[0]?.card?.name).toBe("Lightning Bolt");

    const alone = fakeScryfall(list(), list(emeritus));
    expect((await findCards([request], alone)).results[0]?.card?.name).toBe(emeritus.name);
  });

  it("édition demandée : le même tirage en français est préféré, jamais un autre numéro", async () => {
    const print = (id: string, number: string, lang: string) =>
      rawCard("Sol Ring", {
        id,
        set: "c21",
        collector_number: number,
        lang,
        oracle_id: "o-sol",
        image_status: "lowres",
        image_uris: images(id),
      });
    const api = fakeScryfall(
      list(print("en-263", "263", "en")),
      list(print("fr-300", "300", "fr"), print("fr-263", "263", "fr")),
    );
    const { results } = await findCards([{ name: "Sol Ring", set: "c21", number: "263" }], api);
    expect(results[0]).toMatchObject({ card: { id: "fr-263", lang: "fr" }, fallback: false });
    expect(api.url(1).searchParams.get("q")).toBe('((oracle_id:"o-sol" set:c21)) lang:fr');
  });

  it("Image floue E1 : seul le statut « lowres » de Scryfall marque la carte", async () => {
    for (const [image_status, lowRes] of [
      ["lowres", true],
      ["highres_scan", false],
      [undefined, false],
    ] as const) {
      const api = fakeScryfall(
        list(rawCard("Sol Ring", { image_status, image_uris: images("a") })),
        status(404),
      );
      const { results } = await findCards([{ name: "Sol Ring" }], api);
      expect(results[0]?.card?.id).toBeDefined();
      expect(results[0]?.card?.lowRes).toBe(lowRes);
    }
  });

  it("édition demandée sans version française : l'anglaise est gardée", async () => {
    const english = rawCard("Sol Ring", { oracle_id: "o-sol", image_uris: images("en") });
    const api = fakeScryfall(list(english), status(404));
    const { results } = await findCards([{ name: "Sol Ring", set: "cmm", number: "396" }], api);
    expect(results[0]).toMatchObject({ card: { lang: "en" }, fallback: false });
  });

  it("C4 : parmi les tirages français, la haute qualité d'abord puis le plus récent", async () => {
    const fr = (id: string, status: string, released: string) =>
      rawCard("Anneau solaire", {
        oracle_id: "o1",
        lang: "fr",
        image_status: status,
        released_at: released,
        image_uris: images(id),
      });
    const api = fakeScryfall(
      list(rawCard("Sol Ring", { oracle_id: "o1", image_uris: images("en") })),
      list(
        fr("new-low", "good", "2024-01-01"),
        fr("old-high", "highres_scan", "2020-01-01"),
        fr("new-high", "highres_scan", "2023-01-01"),
      ),
    );
    const { results } = await findCards([{ name: "Sol Ring" }], api);

    expect(results[0]?.card?.faces[0]?.previewUrl).toBe(images("new-high").normal);
  });

  it("C4 : sans haute qualité, le tirage français le plus récent est pris", async () => {
    const fr = (id: string, released: string) =>
      rawCard("Anneau solaire", {
        oracle_id: "o1",
        lang: "fr",
        image_status: "good",
        released_at: released,
        image_uris: images(id),
      });
    const api = fakeScryfall(
      list(rawCard("Sol Ring", { oracle_id: "o1", image_uris: images("en") })),
      list(fr("old", "2020-01-01"), fr("new", "2024-01-01")),
    );
    const { results } = await findCards([{ name: "Sol Ring" }], api);

    expect(results[0]?.card?.faces[0]?.previewUrl).toBe(images("new").normal);
  });

  it("plan 4, erreur : une recherche en 404 met le nom dans missing", async () => {
    const api = fakeScryfall(list(rawCard("Sol Ring")), status(404));
    const { results } = await findCards([{ name: "Sol Ring" }, { name: "Carte inconnue" }], api);
    expect(results.map((r) => r.card?.name ?? null)).toEqual(["Sol Ring", null]);
  });

  it("plan 4, erreur : un 503 donne « Scryfall indisponible »", async () => {
    await expect(findCards([{ name: "Sol Ring" }], fakeScryfall(status(503)))).rejects.toThrow(
      "Scryfall indisponible",
    );
  });

  it.each([
    "https://example.com/a.png",
    "http://cards.scryfall.io/a.png",
    "https://cards.scryfall.io.example.com/a.png",
  ])("plan 4, erreur : l'image %s est refusée", async (png) => {
    const bad = rawCard("Sol Ring", { image_uris: { ...images("a"), png } });
    const { results } = await findCards([{ name: "Sol Ring" }], fakeScryfall(list(bad), list(bad)));
    expect(results[0]?.card).toBeNull();
  });

  it("plan 4 : un tirage seulement numérique est refusé", async () => {
    const digital = rawCard("Sol Ring", { digital: true, image_uris: images("digital") });
    const { results } = await findCards(
      [{ name: "Sol Ring" }],
      fakeScryfall(list(digital), status(404)),
    );
    expect(results[0]?.card).toBeNull();
  });

  it("règle 1 : doublons retirés et partie après // non envoyée", async () => {
    const api = fakeScryfall(list(rawCard("Sol Ring"), delver));
    await findCards([{ name: "Sol Ring" }, { name: DELVER }, { name: "Sol Ring" }], api);
    expect(api.url(0).href).toBe("https://api.scryfall.com/cards/collection");
    expect(api.fetch.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(api.sentNames(0)).toEqual(["Sol Ring", "Delver of Secrets"]);
  });

  it.each(["/", "//", " / ", " // ", " /// "])(
    "carte à deux noms : la barre écrite « %s » est comprise",
    async (bar) => {
      const room = rawCard("Funeral Room // Awakening Hall", {
        image_uris: images("room"),
        card_faces: [{ name: "Funeral Room" }, { name: "Awakening Hall" }],
      });
      const api = fakeScryfall(list(room));
      const { results } = await findCards([{ name: `funeral room${bar}Awakening Hall` }], api);
      expect(api.sentNames(0)).toContain("funeral room");
      expect(results[0]?.card?.name).toBe("Funeral Room // Awakening Hall");
      expect(api.fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("carte à deux noms : le nom français avec une barre simple est accepté", async () => {
    const room = rawCard("Funeral Room // Awakening Hall", {
      lang: "fr",
      image_uris: images("room"),
      card_faces: [
        { name: "Funeral Room", printed_name: "Funérarium" },
        { name: "Awakening Hall", printed_name: "Salle d'éveil" },
      ],
    });
    const api = fakeScryfall(list(), list(room));
    const { results } = await findCards([{ name: "Funérarium/Salle d’éveil" }], api);
    expect(results[0]?.card?.name).toBe("Funeral Room // Awakening Hall");
  });

  it("carte à deux noms : une carte simple au même premier nom n'est jamais prise", async () => {
    const api = fakeScryfall(list(rawCard("Bind")), list(rawCard("Bind")));
    const { results } = await findCards([{ name: "Bind // Liberate" }], api);
    expect(results[0]?.card).toBeNull();
  });

  it.each(["Summon: Choco/Mog", "SP//dr, Piloted by Peni"])(
    "une barre dans le vrai nom est gardée : %s",
    async (name) => {
      const api = fakeScryfall(list(rawCard(name, { set: "fin", image_uris: images("bar") })));
      const { results } = await findCards([{ name, set: "fin" }], api);
      expect(api.sentNames(0)).toContain(name);
      expect(results[0]?.card?.name).toBe(name);
      expect(results[0]?.fallback).toBe(false);
    },
  );

  it("règle 2 : majuscules ignorées, première face acceptée, nom demandé gardé", async () => {
    const api = fakeScryfall(list(rawCard("Sol Ring"), delver));
    const { results } = await findCards(
      [{ name: "sol ring" }, { name: "SOL RING" }, { name: "delver of secrets" }],
      api,
    );
    expect(api.sentNames(0)).toEqual(["sol ring", "delver of secrets"]);
    expect(results.map((r) => r.request.name)).toEqual([
      "sol ring",
      "SOL RING",
      "delver of secrets",
    ]);
    expect(results.every((r) => r.card !== null)).toBe(true);
  });

  it("règle 4 : une attente de 550 ms avant chaque requête, sauf la première", async () => {
    // Le paquet, une recherche par nom, puis celle des noms alternatifs de faces.
    const api = fakeScryfall(list(), status(404), status(404), status(404));
    const { results } = await findCards([{ name: "A" }, { name: "B" }], api);
    expect(api.fetch).toHaveBeenCalledTimes(4);
    expect(api.waits()).toEqual([550, 550, 550]);
    expect(results.every((r) => r.card === null)).toBe(true);
  });

  it("règle 5 : sur 429, attendre 30 s puis réussir", async () => {
    const api = fakeScryfall(status(429), list(rawCard("Sol Ring")));
    const { results } = await findCards([{ name: "Sol Ring" }], api);
    expect(api.waits()).toEqual([30_000]);
    expect(results[0]?.card?.name).toBe("Sol Ring");
  });

  it("règle 5 : un second 429 donne « Scryfall indisponible », sans troisième essai", async () => {
    const api = fakeScryfall(status(429), status(429));
    await expect(findCards([{ name: "Sol Ring" }], api)).rejects.toThrow("Scryfall indisponible");
    expect(api.fetch).toHaveBeenCalledTimes(2);
  });

  it("règle 5 : une coupure du réseau donne « Scryfall indisponible »", async () => {
    await expect(
      findCards([{ name: "Sol Ring" }], fakeScryfall(new TypeError("Failed to fetch"))),
    ).rejects.toThrow("Scryfall indisponible");
  });

  it("règle 7 : une réponse mal formée donne « Scryfall indisponible »", async () => {
    await expect(
      findCards([{ name: "Sol Ring" }], fakeScryfall(Response.json({ cards: [] }))),
    ).rejects.toThrow("Scryfall indisponible");
  });

  it("règle 7 : une carte mal formée n'empêche pas de lire les autres", async () => {
    const api = fakeScryfall(list({ name: "Island" }, rawCard("Sol Ring")), status(404));
    const { results } = await findCards([{ name: "Island" }, { name: "Sol Ring" }], api);
    expect(results.map((r) => r.card?.name ?? null)).toEqual([null, "Sol Ring"]);
  });

  it("une annulation garde son erreur d'origine et arrête les requêtes", async () => {
    const controller = new AbortController();
    const api = fakeScryfall(list(), list());
    api.wait.mockImplementation(async () => controller.abort());
    await expect(
      findCards([{ name: "A" }], { ...api, signal: controller.signal }),
    ).rejects.toHaveProperty("name", "AbortError");
    expect(api.fetch).toHaveBeenCalledTimes(1);
  });

  it("E10: deux clients Scryfall en même temps respectent ensemble 550 ms", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ data: [] }));
    const wait = vi.fn(async (_ms: number) => {});
    const first = createClient({ fetch, wait });
    const second = createClient({ fetch, wait });
    await first("https://api.scryfall.com/cards/a");
    await second("https://api.scryfall.com/cards/b");
    await first("https://api.scryfall.com/cards/c");
    expect(wait.mock.calls.map(([ms]) => ms)).toEqual([550, 550]);
  });

  it("flavor: un nom alternatif trouvé est marqué dans les résultats", async () => {
    const boots = rawCard("Swiftfoot Boots", {
      flavor_name: "Air Shoes",
      oracle_id: "boots",
      image_uris: images("shoes"),
    });
    const { results } = await findCards([{ name: "air shoes" }], fakeScryfall(list(), list(boots)));
    expect(results[0]?.flavor).toBe(true);
    const plain = await findCards([{ name: "Sol Ring" }], fakeScryfall(list(rawCard("Sol Ring"))));
    expect(plain.results[0]?.flavor).toBe(false);
  });

  it("Ticket 34, E1+E4+E5 : le jeton simple d'abord, puis le français, le net et le plus récent", async () => {
    const token = (id: string, more: Record<string, unknown> = {}) =>
      rawCard("Treasure", {
        id,
        layout: "token",
        image_status: "highres_scan",
        image_uris: images(id),
        ...more,
      });
    const double = rawCard("Dinosaur // Treasure", {
      id: "double",
      lang: "fr",
      image_uris: undefined,
      card_faces: ["Dinosaur", "Treasure"].map((name) => ({ name, image_uris: images(name) })),
    });
    const old = token("ancien", { released_at: "2019-01-01" });
    const recent = token("recent", { released_at: "2024-01-01" });
    const blurry = token("flou", { released_at: "2025-01-01", image_status: "lowres" });
    const french = token("francais", { lang: "fr", released_at: "2018-01-01" });
    const ask = async (...cards: unknown[]) => {
      const { results } = await findCards(
        [{ name: "Treasure", isToken: true }],
        fakeScryfall(list(...cards)),
      );
      return results[0]?.card?.id;
    };
    expect(await ask(double, old, blurry, recent)).toBe("recent");
    expect(await ask(double, recent, french)).toBe("francais");
    expect(await ask(double)).toBe("double");
    expect(await ask()).toBeUndefined();
  });

  it("Ticket 34, E2+E6 : une requête par jeton, et le même nom ailleurs reste une carte", async () => {
    const token = rawCard("Treasure", { id: "jeton", layout: "token", image_uris: images("t") });
    const api = fakeScryfall(list(), list(), list(), list(token));
    const { results } = await findCards(
      [
        { name: "Treasure" },
        { name: "Treasure", isToken: true },
        { name: "treasure", isToken: true },
      ],
      api,
    );
    expect(results.map(({ card }) => card?.id)).toEqual([undefined, "jeton", "jeton"]);
    const urls = api.fetch.mock.calls.map(([url]) => decodeURIComponent(String(url)));
    expect(urls.filter((url) => url.includes("is:token"))).toHaveLength(1);
  });

  it("Ticket 37, E4 : un jeton déjà identifié se cherche par son oracleId", async () => {
    const api = fakeScryfall(list());
    await findCards([{ name: "Treasure", isToken: true, oracleId: "o-1" }], api);
    expect(decodeURIComponent(String(api.fetch.mock.calls[0]?.[0]))).toContain("oracleid:o-1");
  });

  it("une liste vide ou un nom vide ne fait aucune requête", async () => {
    const api = fakeScryfall();
    expect(await findCards([], api)).toEqual({ results: [] });
    expect((await findCards([{ name: " " }], api)).results[0]?.card).toBeNull();
    expect(api.fetch).not.toHaveBeenCalled();
  });
});

describe("Ticket 53 : file globale multi-onglets", () => {
  type Turn = () => Promise<void> | void;
  /** Faux verrou exclusif : un rappel à la fois, dans l'ordre. `isHeld` : une page endormie le garde. */
  function fakeLocks(isHeld = false) {
    const names: string[] = [];
    const steals: string[] = [];
    const queue: (() => Promise<void>)[] = [];
    let isBusy = isHeld;
    const next = () => {
      const run = isBusy ? undefined : queue.shift();
      if (!run) return;
      isBusy = true;
      void run().finally(() => {
        isBusy = false;
        next();
      });
    };
    return {
      names,
      steals,
      request: (name: string, options: Turn | { steal: true }, callback?: Turn) =>
        new Promise<void>((resolve, reject) => {
          const turn = typeof options === "function" ? options : callback;
          const run = async () => turn?.();
          const entry = () => run().then(resolve, reject);
          names.push(name);
          if (typeof options === "function") queue.push(entry);
          else {
            steals.push(name);
            isBusy = false;
            queue.unshift(entry);
          }
          next();
        }),
    };
  }
  /** Faux stockage partagé : une carte mémoire, lisible par tous les clients. */
  function fakeStorage(initial: Record<string, string> = {}) {
    const map = new Map(Object.entries(initial));
    return {
      map,
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };
  }
  const KEY = "phyrexian-foundry:scryfall-next";

  it("E1 : deux clients partagent le verrou « scryfall » et l'heure suivante, 550 ms entre départs", async () => {
    const locks = fakeLocks();
    const storage = fakeStorage();
    const first = fakeScryfall(list(rawCard("Sol Ring")));
    const second = fakeScryfall(list(rawCard("Island")));
    const firstClient = createClient({ ...first, locks, storage });
    const secondClient = createClient({ ...second, locks, storage });
    await Promise.all([
      firstClient("https://api.scryfall.com/cards/named?exact=Sol%20Ring"),
      secondClient("https://api.scryfall.com/cards/named?exact=Island"),
    ]);
    expect(locks.names).toEqual(["scryfall", "scryfall"]);
    expect(first.waits()).toEqual([]);
    expect(second.waits()).toHaveLength(1);
    expect(second.waits()[0]).toBeGreaterThan(0);
    expect(second.waits()[0]).toBeLessThanOrEqual(550);
    expect(Number(storage.map.get(KEY))).toBeGreaterThan(Date.now());
  });

  it("109 : l'heure gardée arrive en retard dans l'autre onglet, comme dans Firefox : il attend", async () => {
    const locks = fakeLocks();
    const [here, there] = [fakeStorage(), fakeStorage()];
    const late = {
      getItem: here.getItem,
      setItem: (key: string, value: string) => {
        here.setItem(key, value);
        setTimeout(() => there.setItem(key, value), 20);
      },
    };
    const first = fakeScryfall(list(rawCard("Sol Ring")));
    const second = fakeScryfall(list(rawCard("Island")));
    await Promise.all([
      createClient({ ...first, locks, storage: late })(
        "https://api.scryfall.com/cards/named?exact=Sol%20Ring",
      ),
      createClient({ ...second, locks, storage: there })(
        "https://api.scryfall.com/cards/named?exact=Island",
      ),
    ]);
    expect(second.waits()).toHaveLength(1);
  });

  it("E2 : un stockage qui refuse ne bloque pas ; sans verrou ni stockage, la file locale reprend", async () => {
    const locks = fakeLocks();
    const storage = {
      getItem: () => {
        throw new Error("stockage refusé");
      },
      setItem: () => {
        throw new Error("stockage plein");
      },
    };
    const refused = fakeScryfall(list(rawCard("Sol Ring")), list(rawCard("Island")));
    await createClient({ ...refused, locks, storage })(
      "https://api.scryfall.com/cards/named?exact=Sol%20Ring",
    );
    await createClient({ ...refused, locks, storage })(
      "https://api.scryfall.com/cards/named?exact=Island",
    );
    expect(refused.fetch).toHaveBeenCalledTimes(2);
    // Sans stockage utilisable, l'onglet tient encore sa propre pause : 100 ms de verrou, puis 450.
    // Une minuterie peut finir une milliseconde trop tôt : la pause le rattrape.
    const [pause = 0, ...others] = refused.waits();
    expect(others).toEqual([]);
    expect(pause).toBeGreaterThanOrEqual(450);
    expect(pause).toBeLessThanOrEqual(455);
    const local = fakeScryfall(list(rawCard("Sol Ring")), list(rawCard("Island")));
    await createClient({ fetch: local.fetch, wait: local.wait })(
      "https://api.scryfall.com/cards/named?exact=Sol%20Ring",
    );
    await createClient({ fetch: local.fetch, wait: local.wait })(
      "https://api.scryfall.com/cards/named?exact=Island",
    );
    expect(local.fetch).toHaveBeenCalledTimes(2);
    expect(local.waits()).toEqual([550]);
  });

  it("E2 : une heure illisible ou trop lointaine n'attend jamais plus de 550 ms", async () => {
    const locks = fakeLocks();
    const storage = fakeStorage({ [KEY]: "illisible" });
    const api = fakeScryfall(list(rawCard("Sol Ring")));
    await createClient({ ...api, locks, storage })(
      "https://api.scryfall.com/cards/named?exact=Sol%20Ring",
    );
    expect(api.waits()).toEqual([]);
    storage.map.set(KEY, String(Date.now() + 999_999));
    const api2 = fakeScryfall(list(rawCard("Island")));
    await createClient({ ...api2, locks, storage })(
      "https://api.scryfall.com/cards/named?exact=Island",
    );
    expect(api2.waits()).toEqual([550]);
  });

  it("E3 : une coupure du réseau est réessayée après 1 s puis 3 s, puis échoue", async () => {
    const api = fakeScryfall(
      new TypeError("Failed to fetch"),
      new TypeError("Failed to fetch"),
      list(rawCard("Sol Ring")),
    );
    const { results } = await findCards([{ name: "Sol Ring" }], api);
    expect(api.waits()).toEqual([1_000, 3_000]);
    expect(api.fetch).toHaveBeenCalledTimes(3);
    expect(results[0]?.card?.name).toBe("Sol Ring");
    const failing = fakeScryfall(
      new TypeError("Failed to fetch"),
      new TypeError("Failed to fetch"),
      new TypeError("Failed to fetch"),
    );
    await expect(findCards([{ name: "Sol Ring" }], failing)).rejects.toThrow(
      "Scryfall indisponible",
    );
    expect(failing.fetch).toHaveBeenCalledTimes(3);
    expect(failing.waits()).toEqual([1_000, 3_000]);
  });

  it("E4 : un 429 suit Retry-After lisible, sinon 30 s, un seul essai ; les 5xx ne sont pas réessayés", async () => {
    const withRetryAfter = new Response("{}", {
      status: 429,
      headers: { "Retry-After": "5" },
    });
    const api = fakeScryfall(withRetryAfter, list(rawCard("Sol Ring")));
    const { results } = await findCards([{ name: "Sol Ring" }], api);
    expect(api.waits()).toEqual([5_000]);
    expect(results[0]?.card?.name).toBe("Sol Ring");
    const limited = (after: string) =>
      new Response("{}", { status: 429, headers: { "Retry-After": after } });
    const waitsFor = async (after: string) => {
      const asked = fakeScryfall(limited(after), list(rawCard("Sol Ring")));
      await findCards([{ name: "Sol Ring" }], asked);
      return asked.waits();
    };
    expect(await waitsFor("bientôt")).toEqual([30_000]);
    // Une attente longue est tenue en entier : on ne revient jamais plus tôt que demandé.
    expect(await waitsFor("61")).toEqual([61_000]);
    const tooLong = fakeScryfall(limited("3600"));
    await expect(findCards([{ name: "Sol Ring" }], tooLong)).rejects.toThrow(
      "Scryfall indisponible",
    );
    expect(tooLong.fetch).toHaveBeenCalledTimes(1);
    const serverError = fakeScryfall(status(500));
    await expect(findCards([{ name: "Sol Ring" }], serverError)).rejects.toThrow(
      "Scryfall indisponible",
    );
    expect(serverError.fetch).toHaveBeenCalledTimes(1);
    expect(serverError.waits()).toEqual([]);
  });

  it("98 : un verrou gardé sans fin par une page endormie est repris, un tour après l'autre", async () => {
    vi.useFakeTimers();
    try {
      const locks = fakeLocks(true);
      const api = fakeScryfall(list(rawCard("Sol Ring")), list(rawCard("Island")));
      const client = createClient({ ...api, locks, storage: fakeStorage() });
      const both = Promise.all([
        client("https://api.scryfall.com/cards/named?exact=Sol%20Ring"),
        client("https://api.scryfall.com/cards/named?exact=Island"),
      ]);
      await vi.advanceTimersByTimeAsync(2_500);
      expect(api.fetch).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(8_000);
      await both;
      expect(api.fetch).toHaveBeenCalledTimes(2);
      expect(locks.steals).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("E5 : un arrêt pendant la pause libère la place et garde son erreur", async () => {
    const locks = fakeLocks();
    const storage = fakeStorage({ [KEY]: String(Date.now() + 550) });
    const controller = new AbortController();
    const api = fakeScryfall(list(rawCard("Sol Ring")));
    api.wait.mockImplementation(async () => {
      controller.abort();
      await new Promise<void>(() => {});
    });
    await expect(
      createClient({ ...api, locks, storage, signal: controller.signal })(
        "https://api.scryfall.com/cards/named?exact=Sol%20Ring",
      ),
    ).rejects.toHaveProperty("name", "AbortError");
    expect(api.fetch).not.toHaveBeenCalled();
  });

  it("E5 : un arrêt pendant l'attente du verrou libère la place aussitôt", async () => {
    const locks = fakeLocks();
    const storage = fakeStorage({ [KEY]: String(Date.now() + 550) });
    let releaseFirst!: () => void;
    const firstWait = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const first = fakeScryfall(list(rawCard("Sol Ring")));
    first.wait.mockImplementation(async () => firstWait);
    const controller = new AbortController();
    const second = fakeScryfall(list(rawCard("Island")));
    const firstDone = createClient({ ...first, locks, storage })(
      "https://api.scryfall.com/cards/named?exact=Sol%20Ring",
    );
    const secondDone = createClient({
      ...second,
      locks,
      storage,
      signal: controller.signal,
    })("https://api.scryfall.com/cards/named?exact=Island");
    await Promise.resolve();
    await Promise.resolve();
    controller.abort();
    await expect(secondDone).rejects.toHaveProperty("name", "AbortError");
    expect(second.fetch).not.toHaveBeenCalled();
    releaseFirst();
    await firstDone;
    expect(first.fetch).toHaveBeenCalledTimes(1);
  });
});
