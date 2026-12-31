import { describe, expect, it, vi } from "vitest";
import { HELPER_MISSING } from "../src/domain/card.ts";
import { loadImage } from "../src/workers/load-image.ts";

const URL_PNG = "https://cards.scryfall.io/png/a.png";
const image = () => new Response(new Uint8Array([1, 2, 3]));
const answers = (...list: (Response | "coupure")[]) =>
  vi.fn<typeof globalThis.fetch>(async () => {
    const next = list.shift();
    if (!next || next === "coupure") throw new TypeError("Failed to fetch");
    return next;
  });

describe("téléchargement d'une image", () => {
  it("E2 : une coupure, puis une panne du serveur, se retentent", async () => {
    const fetch = answers("coupure", new Response(null, { status: 503 }), image());
    const wait = vi.fn(async () => {});
    expect([...(await loadImage(URL_PNG, { fetch, wait }))]).toEqual([1, 2, 3]);
    expect(wait.mock.calls).toEqual([[500], [2000]]);
  });

  it("E2 : après deux nouveaux essais, l'échec est définitif", async () => {
    const fetch = answers("coupure", "coupure", "coupure", image());
    await expect(loadImage(URL_PNG, { fetch, wait: async () => {} })).rejects.toThrow(
      "Image indisponible (réseau)",
    );
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("E2 : une image absente, ou l'aide absente, ne se retente pas", async () => {
    const missing = answers(new Response(null, { status: 404 }));
    await expect(loadImage(URL_PNG, { fetch: missing })).rejects.toThrow("(404)");
    expect(missing).toHaveBeenCalledTimes(1);
    const page = answers(new Response("<html>", { headers: { "content-type": "text/html" } }));
    await expect(
      loadImage("https://media.wizards.com/2023/lci/fr_4f1e1b404a.png", { fetch: page }),
    ).rejects.toThrow(HELPER_MISSING);
    expect(page).toHaveBeenCalledTimes(1);
  });
});
