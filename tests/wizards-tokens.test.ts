import { afterEach, describe, expect, it, vi } from "vitest";
import {
  findFrenchToken,
  listWizardsPrintings,
  readCatalogue,
} from "../src/adapters/wizards-tokens.ts";
import { type Card, isCardImage } from "../src/domain/card.ts";
import { imageSource } from "../src/domain/source.ts";

const TREASURE = "3c549374-6c37-42e0-8d88-a8555d46732d";
const OTHER = "4ece8767-a2e0-42fc-aadf-86a4ae863343";
const row = (number: string, oracleId: string, name: string, french: string, path: string) => [
  number,
  oracleId,
  name,
  french,
  path,
  "token",
  "Token",
];
const catalogue = {
  tlci: {
    name: "Ixalan Tokens",
    released_at: "2023-11-17",
    size: [744, 1039],
    cards: [
      row("1", TREASURE, "Treasure", "Trésor", "2023/lci/4f1e1b404a.png"),
      row("2", TREASURE, "Treasure", "Trésor", "2023/lci/4f1e1b404a.webp"),
      ["mal", "formée"],
    ],
  },
  tmh3: {
    name: "Horizons Tokens",
    released_at: "2024-06-14",
    size: [744, 1039],
    cards: [
      row("34", TREASURE, "Treasure", "Trésor", "2024/mh3/fa23f39630.png"),
      row("35", OTHER, "Spirit", "Esprit", "2024/mh3/aa23f39630.png"),
      row("36", OTHER, "Spirit", "Esprit", "../secret/aa23f39630.png"),
    ],
  },
  casse: "illisible",
};
const card = (oracleId: string, faces = 1): Card => ({
  id: "base",
  oracleId,
  name: "Treasure",
  set: "tcmm",
  number: "1",
  lang: "en",
  faces: Array.from({ length: faces }, () => ({
    name: "Treasure",
    previewUrl: "https://cards.scryfall.io/normal/x.jpg",
    originalUrl: "https://cards.scryfall.io/png/x.png",
  })),
});
const serve = (answer: () => Response) => {
  const send = vi.fn<typeof fetch>(async () => answer());
  vi.stubGlobal("fetch", send);
  return send;
};

afterEach(() => vi.unstubAllGlobals());

describe("jetons de Wizards", () => {
  it("E1 : le catalogue est lu une seule fois, les lignes mal formées et les .webp sont ignorées", async () => {
    const send = serve(() => Response.json(catalogue));
    await findFrenchToken("Trésor");
    await listWizardsPrintings(card(TREASURE));
    expect(send).toHaveBeenCalledTimes(1);
    expect(readCatalogue(catalogue).map(({ set, number }) => `${set} ${number}`)).toEqual([
      "tmh3 34",
      "tmh3 35",
      "tlci 1",
    ]);
    expect(readCatalogue("autre chose")).toEqual([]);
  });

  it("E1 : une panne du catalogue se retente, et « Trésor » reste cherché tel quel", async () => {
    let status = 503;
    serve(() => (status === 200 ? Response.json(catalogue) : new Response("", { status })));
    expect(await findFrenchToken("Trésor")).toBeUndefined();
    status = 200;
    expect(await findFrenchToken("Trésor")).toBeDefined();
  });

  it("E2 : le français puis l'anglais, avec des images admises dans un deck", async () => {
    serve(() => Response.json(catalogue));
    const found = await listWizardsPrintings(card(TREASURE));
    expect(found.map(({ card: { lang, set, number } }) => `${lang} ${set} ${number}`)).toEqual([
      "fr tmh3 34",
      "fr tlci 1",
      "en tmh3 34",
      "en tlci 1",
    ]);
    const first = found[0]?.card as Card;
    expect(first.faces[0]?.originalUrl).toBe(
      "https://media.wizards.com/2024/mh3/fr_fa23f39630.png",
    );
    expect(isCardImage(first.faces[0]?.originalUrl ?? "")).toBe(true);
    expect(imageSource(first)).toBe("wizards");
    expect(new Set(found.map((printing) => printing.card.id)).size).toBe(4);
  });

  it("E3 : même nom mais autre oracleId, ou jeton double, rien n'est proposé", async () => {
    serve(() => Response.json(catalogue));
    expect(await listWizardsPrintings(card("00000000-0000-4000-8000-000000000000"))).toEqual([]);
    expect(await listWizardsPrintings(card(TREASURE, 2))).toEqual([]);
  });

  it("E4 : le nom français, sans tenir compte des accents ni de la casse", async () => {
    serve(() => Response.json(catalogue));
    expect(await findFrenchToken(" tresor ")).toEqual({ name: "Treasure", oracleId: TREASURE });
    expect(await findFrenchToken("Treasure")).toBeUndefined();
  });

  it("E5 : une autre adresse de Wizards n'entre pas dans un deck", () => {
    for (const path of ["2024/mh3/fr_fa23f39630.jpg", "2024/../fr_fa23f39630.png", "x.png", ""])
      expect(isCardImage(`https://media.wizards.com/${path}`)).toBe(false);
  });
});
