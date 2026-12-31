/** Fabrique des pages Gatherer de test : aucune requête réseau. */

export const HASH_A = "a".repeat(64);
export const HASH_B = "b".repeat(64);
export const HASH_C = "c".repeat(64);
export const HASH_D = "d".repeat(64);

export function imageUrl(hash: string): string {
  return `https://gatherer-static.wizards.com/Cards/medium/${hash}.png`;
}

type CardOverrides = Record<string, unknown>;

/** Un objet carte au format du texte concaténé des `push`. */
export function cardJson(overrides: CardOverrides = {}): string {
  const card: Record<string, unknown> = {
    resourceId: "res-1",
    instanceName: "Pétition de la phénix",
    oracleName: "Phyrexian Petition",
    setCode: "TST",
    setName: "Test Set",
    cardNumber: "42",
    languageCode: "fr-fr",
    setReleaseDate: "2026-11-13T00:00:00Z",
    imageUrls: { default: imageUrl(HASH_A) },
    ...overrides,
  };
  return JSON.stringify(card);
}

/** Une page HTML composée des appels `self.__next_f.push([1, "…"])` donnés. */
export function pageFromPushes(...chunks: string[]): string {
  const pushes = chunks
    .map((chunk) => `self.__next_f.push([1,${JSON.stringify(chunk)}]);`)
    .join("\n");
  return `<html><body><script>${pushes}</script></body></html>`;
}

export function pageFromCards(...cards: string[]): string {
  return pageFromPushes(cards.join(""));
}
