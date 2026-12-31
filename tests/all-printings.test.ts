import { afterEach, describe, expect, it, vi } from "vitest";
import { searchSource } from "../src/adapters/all-printings.ts";
import {
  type CardSearch,
  createPrintingsQueue,
  isRead,
  type PrintingsState,
  printingsKey,
} from "../src/app/printings-queue.ts";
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

/** La vraie recherche des deux sources, derrière la file. Garde chaque état de la carte. */
function open() {
  const states: CardSearch[] = [];
  const onChange = ({ cards }: PrintingsState) => {
    const now = cards[printingsKey(card)];
    if (now && now !== states.at(-1)) states.push(now);
  };
  const queue = createPrintingsQueue({ search: searchSource, onChange });
  const read = () =>
    vi.waitFor(() => {
      const now = states.at(-1);
      if (!now || !isRead(now)) throw new Error("recherche en cours");
      return now;
    });
  return { queue, states, read };
}

async function readAll() {
  const { queue, read } = open();
  queue.request(card);
  return read();
}

const sources = ({ printings }: CardSearch) => printings.map(({ source }) => source);
const langOf = (url: string) => new URL(url, "http://site.test").searchParams.get("lang");
const scryfallPage = () => Response.json({ data: [scryfallCard], total_cards: 1 });
const onePage = (editions: unknown[]) => Response.json({ page: 1, pages: 1, editions });

/** L'aide présente, Scryfall en marche ; `gatherer` répond pour les éditions. */
const answer = (gatherer: (url: string) => Response, scryfall = scryfallPage) =>
  stubFetch((url) => {
    if (url === "/aide/etat") return Response.json({ version: 1 });
    if (url.includes("api.scryfall.com")) return scryfall();
    if (url.includes("/aide/gatherer/editions")) return gatherer(url);
    throw new Error(`requête inattendue ${url}`);
  });
const frenchOnly = (url: string) => onePage(langOf(url) === "fr" ? [gathererEdition] : []);

describe("toutes les éditions d'une carte", () => {
  it("E1+E3: les deux sources, une étape par page", async () => {
    const fetchMock = answer(frenchOnly);
    const { queue, states, read } = open();
    queue.request(card);
    const end = await read();
    expect([end.scryfall.status, end.gatherer.status]).toEqual(["done", "done"]);
    expect(sources(end)).toEqual(["gatherer", "scryfall"]);
    const pages = states.flatMap(({ gatherer }) => gatherer.page ?? []);
    expect(pages).toContainEqual({ lang: "fr", page: 1, pages: 1 });
    expect(pages).toContainEqual({ lang: "en", page: 1, pages: 1 });
    const asked = fetchMock.mock.calls.filter(([url]) => !String(url).includes("/catalogues/"));
    expect(asked).toHaveLength(4);
  });

  it("E1: sans l'aide, aucune requête Gatherer", async () => {
    const fetchMock = stubFetch((url) => {
      if (url === "/aide/etat") throw new TypeError("Failed to fetch");
      if (url.includes("api.scryfall.com")) return scryfallPage();
      throw new Error(`requête inattendue ${url}`);
    });
    const end = await readAll();
    expect(end.gatherer.status).toBe("no-aide");
    expect(end.printings).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("editions"))).toEqual([]);
  });

  it("E4: panne Gatherer garde Scryfall ; carte absente donne unknown", async () => {
    answer(() => new Response("panne", { status: 503 }));
    const down = await readAll();
    expect(down.gatherer.status).toBe("failed");
    expect(sources(down)).toEqual(["scryfall"]);
    answer(() => new Response("absente", { status: 404 }));
    const unknown = await readAll();
    expect(unknown.gatherer.status).toBe("unknown");
    expect(unknown.printings).toHaveLength(1);
  });

  it("E5: panne Scryfall n'empêche pas Gatherer", async () => {
    answer(frenchOnly, () => new Response("panne", { status: 503 }));
    const end = await readAll();
    expect([end.scryfall.status, end.gatherer.status]).toEqual(["failed", "done"]);
    expect(sources(end)).toEqual(["gatherer"]);
  });

  it("E4: « Réessayer » ne relance que Gatherer et ne double aucune édition", async () => {
    let down = true;
    const fetchMock = answer((url) =>
      langOf(url) === "en" && down ? new Response("panne", { status: 502 }) : frenchOnly(url),
    );
    const { queue, states, read } = open();
    queue.request(card);
    const first = await read();
    expect(first.gatherer.status).toBe("failed");
    expect(sources(first)).toEqual(["gatherer", "scryfall"]);
    down = false;
    const before = states.length;
    queue.retryCard(card);
    const second = await read();
    expect(second.gatherer.status).toBe("done");
    expect(states.slice(before).map(({ printings }) => printings.length)).not.toContain(3);
    expect(second.printings).toHaveLength(2);
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).includes("api.scryfall.com")),
    ).toHaveLength(1);
  });

  it("E3: l'avancement de Gatherer ne recule jamais", async () => {
    answer((url) => {
      const page = Number(new URL(url, "http://site.test").searchParams.get("page"));
      return Response.json({ page, pages: 2, editions: [{ ...gathererEdition, id: url }] });
    });
    const { queue, states, read } = open();
    queue.request(card);
    await read();
    const progress = states
      .filter(({ gatherer }) => gatherer.status === "running")
      .map(({ gatherer }) => gatherer.progress);
    expect([...new Set(progress)]).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  it("E4: des pages lisibles mais sans cette carte valent une carte absente", async () => {
    answer(() => onePage([]));
    expect((await readAll()).gatherer.status).toBe("unknown");
  });

  it("un arrêt ne laisse jamais une liste incomplète, et la recherche peut reprendre", async () => {
    answer(frenchOnly);
    const { queue, states, read } = open();
    queue.request(card);
    await vi.waitFor(() => expect(states.at(-1)?.scryfall.status).toBe("done"));
    queue.stop();
    const stopped = states.at(-1);
    if (stopped?.gatherer.status === "pending") expect(sources(stopped)).toEqual(["scryfall"]);
    queue.request(card);
    expect(sources(await read())).toEqual(["gatherer", "scryfall"]);
  });

  it("la langue passe avant la source : tout le français, puis tout l'anglais, par date", async () => {
    const edition = (id: string, lang: string, releasedAt: string) => ({
      ...gathererEdition,
      id,
      lang,
      releasedAt,
    });
    answer(
      (url) =>
        onePage(
          langOf(url) === "fr"
            ? [edition("fr-2022", "fr", "2022-01-01"), edition("fr-2010", "fr", "2010-01-01")]
            : [edition("en-2025", "en", "2025-01-01")],
        ),
      () =>
        Response.json({
          data: [
            { ...scryfallCard, id: "s-en-2024", released_at: "2024-01-01" },
            { ...scryfallCard, id: "s-fr-2020", lang: "fr", released_at: "2020-01-01" },
          ],
          total_cards: 2,
        }),
    );
    expect((await readAll()).printings.map((printing) => printing.card.id)).toEqual([
      "gatherer:fr-2022",
      "s-fr-2020",
      "gatherer:fr-2010",
      "gatherer:en-2025",
      "s-en-2024",
    ]);
  });
});
