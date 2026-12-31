import * as v from "valibot";
import type { Card } from "../domain/card.ts";
import type { DeckToken } from "../domain/deck-tokens.ts";
import { createClient, type LookupOptions, toCard } from "./scryfall.ts";

const COLLECTION = "https://api.scryfall.com/cards/collection";
/** Le plus grand groupe que Scryfall accepte. */
const BATCH_SIZE = 75;

const Parts = v.object({
  name: v.string(),
  all_parts: v.array(
    v.object({
      id: v.string(),
      component: v.string(),
      name: v.string(),
      type_line: v.optional(v.string()),
    }),
  ),
});
type Part = v.InferOutput<typeof Parts>["all_parts"][number];

const Kind = v.object({
  layout: v.optional(v.string(), ""),
  type_line: v.optional(v.string(), ""),
});

/** Une carte liée qui peut être un jeton. Morph et Manifest se disent simples « Creature ». */
const isCandidate = ({ component, name }: Part, source: string) =>
  !name.endsWith("Checklist") &&
  (component === "token" || (component === "combo_piece" && name !== source));

/** Un jeton, ou une carte d'aide : emblème, donjon, « The Monarch », « Morph ». Une carte du jeu, non. */
const isToken = (raw: unknown) => {
  const { layout, type_line } = v.parse(Kind, raw);
  return (
    ["token", "double_faced_token", "emblem", "dungeon"].includes(layout) ||
    /^(Token|Emblem|Dungeon|Card)\b/.test(type_line)
  );
};

/** Les cartes d'aide que Scryfall oublie parfois de lier, reconnues au texte anglais. */
const HELPERS: ReadonlyArray<[RegExp, string]> = [
  [/\bbecomes? the monarch\b/, "The Monarch"],
  [/^Foretell\b/m, "Foretell"],
];
const Rules = v.object({
  oracle_text: v.optional(v.string(), ""),
  card_faces: v.optional(v.array(v.object({ oracle_text: v.optional(v.string(), "") })), []),
});

const linkedNames = (raw: unknown) => {
  const parsed = v.safeParse(Parts, raw);
  return parsed.success ? parsed.output.all_parts.map(({ name }) => name) : [];
};
const rulesText = (raw: unknown) => {
  const parsed = v.safeParse(Rules, raw);
  if (!parsed.success) return "";
  const { oracle_text, card_faces } = parsed.output;
  return [oracle_text, ...card_faces.map((face) => face.oracle_text)].join("\n");
};

/** Les jetons que créent ces cartes, chacun une fois, dans l'ordre du deck. */
export async function findDeckTokens(
  cards: Card[],
  options: LookupOptions & { onProgress?: (progress: number) => void } = {},
): Promise<DeckToken[]> {
  const request = createClient(options);
  /** Lit les cartes demandées, par groupes, en avançant la barre de `from` à `to`. */
  const read = async (identifiers: object[], from: number, to: number) => {
    const found: unknown[] = [];
    for (let start = 0; start < identifiers.length; start += BATCH_SIZE) {
      const { data } = await request(COLLECTION, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers: identifiers.slice(start, start + BATCH_SIZE) }),
      });
      found.push(...data);
      const done = Math.min((start + BATCH_SIZE) / identifiers.length, 1);
      options.onProgress?.(from + (to - from) * done);
    }
    return found;
  };

  const wanted = new Map(
    cards.map(({ oracleId, name }) => [
      oracleId ?? name,
      oracleId ? { oracle_id: oracleId } : { name: name.split(" // ")[0] ?? name },
    ]),
  );
  const sources = await read([...wanted.values()], 0, 0.7);
  const ids = new Set(
    sources.flatMap((raw) => {
      const parsed = v.safeParse(Parts, raw);
      if (!parsed.success) return [];
      const { all_parts, name } = parsed.output;
      return all_parts.filter((part) => isCandidate(part, name)).map(({ id }) => id);
    }),
  );
  const linked = new Set(sources.flatMap(linkedNames));
  const forgotten = HELPERS.filter(
    ([rule, name]) => !linked.has(name) && sources.some((raw) => rule.test(rulesText(raw))),
  );
  const tokens = new Map<string, DeckToken>();
  for (const raw of await read(
    [...[...ids].map((id) => ({ id })), ...forgotten.map(([, name]) => ({ name }))],
    0.7,
    1,
  )) {
    const found = isToken(raw) && toCard(raw);
    if (!found) continue;
    const { name, set, number } = found.card;
    const oracleId = found.oracleId ?? found.card.id;
    // Un même jeton a souvent plusieurs tirages : le premier trouvé suffit.
    if (!tokens.has(oracleId)) tokens.set(oracleId, { name, set, number, oracleId });
  }
  return [...tokens.values()];
}
