import { describe, expect, it, vi } from "vitest";
import { findCards } from "../src/adapters/scryfall.ts";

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
    { name: "Delver of Secrets", image_uris: images("front") },
    { name: "Insectile Aberration", image_uris: images("back") },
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
  const sentNames = (call: number): string[] =>
    JSON.parse(String(fetch.mock.calls[call]?.[1]?.body)).identifiers.map(
      (identifier: { name: string }) => identifier.name,
    );
  return { fetch, wait, url, sentNames, waits: () => wait.mock.calls.map(([ms]) => ms) };
}

describe("findCards", () => {
  it("plan 1, normal : Sol Ring a 1 face et Delver of Secrets en a 2", async () => {
    const api = fakeScryfall(list(rawCard("Sol Ring"), delver));
    const { found, missing } = await findCards(["Sol Ring", DELVER], api);

    expect(missing).toEqual([]);
    expect([...found.keys()]).toEqual(["Sol Ring", DELVER]);
    expect(found.get("Sol Ring")).toEqual({
      id: "id-Sol Ring",
      name: "Sol Ring",
      set: "cmm",
      number: "396",
      lang: "en",
      faces: [
        {
          name: "Sol Ring",
          previewUrl: "https://cards.scryfall.io/normal/Sol Ring.jpg",
          originalUrl: "https://cards.scryfall.io/png/Sol Ring.png",
        },
      ],
    });
    expect(found.get(DELVER)?.faces).toEqual([
      {
        name: "Delver of Secrets",
        previewUrl: images("front").normal,
        originalUrl: images("front").png,
      },
      {
        name: "Insectile Aberration",
        previewUrl: images("back").normal,
        originalUrl: images("back").png,
      },
    ]);
  });

  it("plan 2, limite : 76 noms donnent 2 paquets et une attente entre les deux", async () => {
    const names = Array.from({ length: 76 }, (_, index) => `Card ${index}`);
    const cards = names.map((name) => rawCard(name));
    const api = fakeScryfall(list(...cards.slice(0, 75)), list(...cards.slice(75)));
    const { found, missing } = await findCards(names, api);

    expect(api.fetch).toHaveBeenCalledTimes(2);
    expect([api.sentNames(0).length, api.sentNames(1).length]).toEqual([75, 1]);
    expect(api.waits()).toEqual([550]);
    expect(found.size).toBe(76);
    expect(missing).toEqual([]);
  });

  it("plan 3, repli : Anneau solaire, absent du paquet, est trouvé par la recherche", async () => {
    const api = fakeScryfall(
      Response.json({ data: [], not_found: [{ name: "Anneau solaire" }] }),
      list(rawCard("Sol Ring"), rawCard("Autre")),
    );
    const { found, missing } = await findCards(["Anneau solaire"], api);

    expect(found.get("Anneau solaire")?.name).toBe("Sol Ring");
    expect(missing).toEqual([]);
    expect(api.url(1).pathname).toBe("/cards/search");
    expect(api.url(1).searchParams.get("include_multilingual")).toBe("true");
    expect(api.url(1).searchParams.get("q")).toBe('!"Anneau solaire" lang:any');
    expect(api.waits()).toEqual([550]);
  });

  it("plan 4, erreur : une recherche en 404 met le nom dans missing", async () => {
    const api = fakeScryfall(list(rawCard("Sol Ring")), status(404));
    const { found, missing } = await findCards(["Sol Ring", "Carte inconnue"], api);
    expect([...found.keys()]).toEqual(["Sol Ring"]);
    expect(missing).toEqual(["Carte inconnue"]);
  });

  it("plan 4, erreur : un 503 donne « Scryfall indisponible »", async () => {
    await expect(findCards(["Sol Ring"], fakeScryfall(status(503)))).rejects.toThrow(
      "Scryfall indisponible",
    );
  });

  it.each([
    "https://example.com/a.png",
    "http://cards.scryfall.io/a.png",
    "https://cards.scryfall.io.example.com/a.png",
  ])("plan 4, erreur : l'image %s est refusée", async (png) => {
    const bad = rawCard("Sol Ring", { image_uris: { ...images("a"), png } });
    const { found, missing } = await findCards(["Sol Ring"], fakeScryfall(list(bad), list(bad)));
    expect(found.size).toBe(0);
    expect(missing).toEqual(["Sol Ring"]);
  });

  it("règle 1 : doublons retirés et partie après // non envoyée", async () => {
    const api = fakeScryfall(list(rawCard("Sol Ring"), delver));
    await findCards(["Sol Ring", DELVER, "Sol Ring"], api);
    expect(api.url(0).href).toBe("https://api.scryfall.com/cards/collection");
    expect(api.fetch.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(api.sentNames(0)).toEqual(["Sol Ring", "Delver of Secrets"]);
  });

  it("règle 2 : majuscules ignorées, première face acceptée, nom demandé gardé comme clé", async () => {
    const api = fakeScryfall(list(rawCard("Sol Ring"), delver));
    const { found, missing } = await findCards(["sol ring", "SOL RING", "delver of secrets"], api);
    expect(api.sentNames(0)).toEqual(["sol ring", "delver of secrets"]);
    expect([...found.keys()]).toEqual(["sol ring", "SOL RING", "delver of secrets"]);
    expect(missing).toEqual([]);
  });

  it("règle 4 : une attente de 550 ms avant chaque requête, sauf la première", async () => {
    const api = fakeScryfall(list(), status(404), status(404));
    const { missing } = await findCards(["A", "B"], api);
    expect(api.waits()).toEqual([550, 550]);
    expect(missing).toEqual(["A", "B"]);
  });

  it("règle 5 : sur 429, attendre 30 s puis réussir", async () => {
    const api = fakeScryfall(status(429), list(rawCard("Sol Ring")));
    const { found } = await findCards(["Sol Ring"], api);
    expect(api.waits()).toEqual([30_000]);
    expect(found.size).toBe(1);
  });

  it("règle 5 : un second 429 donne « Scryfall indisponible », sans troisième essai", async () => {
    const api = fakeScryfall(status(429), status(429));
    await expect(findCards(["Sol Ring"], api)).rejects.toThrow("Scryfall indisponible");
    expect(api.fetch).toHaveBeenCalledTimes(2);
  });

  it("règle 5 : une coupure du réseau donne « Scryfall indisponible »", async () => {
    const api = fakeScryfall(new TypeError("Failed to fetch"));
    await expect(findCards(["Sol Ring"], api)).rejects.toThrow("Scryfall indisponible");
  });

  it("règle 7 : une réponse mal formée donne « Scryfall indisponible »", async () => {
    const api = fakeScryfall(Response.json({ cards: [] }));
    await expect(findCards(["Sol Ring"], api)).rejects.toThrow("Scryfall indisponible");
  });

  it("règle 7 : une carte mal formée n'empêche pas de lire les autres", async () => {
    const api = fakeScryfall(list({ name: "Island" }, rawCard("Sol Ring")), status(404));
    const { found, missing } = await findCards(["Island", "Sol Ring"], api);
    expect([...found.keys()]).toEqual(["Sol Ring"]);
    expect(missing).toEqual(["Island"]);
  });

  it("une annulation garde son erreur d'origine et arrête les requêtes", async () => {
    const controller = new AbortController();
    const api = fakeScryfall(list(), list());
    api.wait.mockImplementation(async () => controller.abort());
    await expect(findCards(["A"], { ...api, signal: controller.signal })).rejects.toHaveProperty(
      "name",
      "AbortError",
    );
    expect(api.fetch).toHaveBeenCalledTimes(1);
  });

  it("une liste vide ou un nom vide ne fait aucune requête", async () => {
    const api = fakeScryfall();
    expect(await findCards([], api)).toEqual({ found: new Map(), missing: [] });
    expect((await findCards([" "], api)).missing).toEqual([" "]);
    expect(api.fetch).not.toHaveBeenCalled();
  });
});
