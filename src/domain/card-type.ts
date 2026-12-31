/** Groupes de types de cartes, dans l'ordre d'affichage des filtres (ticket 38a). */
export const CARD_GROUPS = [
  "creatures",
  "planeswalkers",
  "battles",
  "instants",
  "sorceries",
  "artifacts",
  "enchantments",
  "lands",
  "kindred",
  "planes",
  "phenomena",
  "schemes",
  "conspiracies",
  "dungeons",
  "vanguards",
  "tokens",
  "other",
] as const;

export type CardGroup = (typeof CARD_GROUPS)[number];

const BY_TYPE: Record<string, CardGroup> = {
  Creature: "creatures",
  Planeswalker: "planeswalkers",
  Battle: "battles",
  Instant: "instants",
  Sorcery: "sorceries",
  Artifact: "artifacts",
  Enchantment: "enchantments",
  Land: "lands",
  Plane: "planes",
  Phenomenon: "phenomena",
  Scheme: "schemes",
  Conspiracy: "conspiracies",
  Dungeon: "dungeons",
  Vanguard: "vanguards",
};

/**
 * Classe une carte selon son `typeLine` Scryfall, en anglais.
 * Planeswalker d'abord, puis créature, puis le premier type reconnu imprimé.
 * Un jeton ou un emblème reste un jeton, quels que soient ses autres types.
 * « Kindred » ne compte que s'il est seul. Absent ou inconnu : « other ».
 */
export function cardGroup(typeLine: string | undefined): CardGroup {
  if (!typeLine) return "other";
  const types =
    typeLine
      .split(/\s*[—-]\s*/)[0]
      ?.split(/\s+/)
      .filter(Boolean) ?? [];
  if (types.includes("Token") || types.includes("Emblem")) return "tokens";
  if (types.length === 1 && types[0] === "Kindred") return "kindred";
  if (types.includes("Planeswalker")) return "planeswalkers";
  if (types.includes("Creature")) return "creatures";
  for (const type of types) {
    const group = BY_TYPE[type];
    if (group) return group;
  }
  return "other";
}
