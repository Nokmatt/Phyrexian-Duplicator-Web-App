import type { Card } from "../domain/card.ts";
import { type Printing, sortPrintings } from "../domain/printing.ts";
import { createClient, exactName, type LookupOptions, toCard } from "./scryfall.ts";

export type PrintingOptions = LookupOptions & {
  /** `progress`, de 0 à 1 : part des tirages reçus. Absent si Scryfall ne donne pas le total. */
  onPage?: (printings: Printing[], progress?: number) => void;
};

export async function listPrintings(
  card: Card,
  options: PrintingOptions = {},
): Promise<Printing[]> {
  const request = createClient(options);
  const identity = card.oracleId ? `oracleid:${card.oracleId}` : exactName(card.name);
  const params = new URLSearchParams({
    unique: "prints",
    order: "released",
    dir: "desc",
    include_multilingual: "true",
    include_extras: "true",
    include_variations: "true",
    q: `${identity} (lang:fr or lang:en) -is:digital -layout:art_series`,
  });
  let url: string | undefined = `https://api.scryfall.com/cards/search?${params}`;
  const collected: Printing[] = [];
  const seen = new Set<string>();
  let received = 0;
  while (url) {
    const page = await request(url);
    const pagePrintings: Printing[] = [];
    for (const raw of page.data) {
      const valid = toCard(raw);
      if (!valid) continue;
      if (valid.card.lang !== "fr" && valid.card.lang !== "en") continue;
      if (valid.layout === "art_series") continue;
      if (seen.has(valid.card.id)) continue;
      seen.add(valid.card.id);
      pagePrintings.push({
        card: valid.card,
        source: "scryfall",
        setName: valid.setName,
        releasedAt: valid.releasedAt ?? "",
        fullArt: valid.fullArt,
        foil: valid.finishes.includes("foil") || valid.finishes.includes("etched"),
        highRes: valid.imageStatus === "highres_scan",
      });
    }
    collected.push(...sortPrintings(pagePrintings));
    received += page.data.length;
    options.onPage?.([...collected], page.total ? Math.min(1, received / page.total) : undefined);
    url = page.nextPage;
  }
  return collected;
}
