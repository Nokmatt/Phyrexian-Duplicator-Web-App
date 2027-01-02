import * as v from "valibot";
import type { Card } from "../domain/card.ts";
import type { DeckToken } from "../domain/deck-tokens.ts";
import { createClient, type LookupOptions, toCard, tokenSources } from "./scryfall.ts";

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
  ...["Dungeon of the Mad Mage", "Lost Mine of Phandelver", "Tomb of Annihilation"].map(
    (name): [RegExp, string] => [/\bventure into the dungeon\b/i, name],
  ),
  [/\b(?:take|takes) the initiative\b|\bventure into undercity\b/i, "Undercity"],
  [/^Foretell\b/m, "Foretell"],
  [/^(?:Mega)?morph\b/im, "Morph"],
];
const Rules = v.object({
  oracle_text: v.optional(v.string(), ""),
  card_faces: v.optional(v.array(v.object({ oracle_text: v.optional(v.string(), "") })), []),
});

const Named = v.object({ name: v.string() });
const Identified = v.object({ id: v.string() });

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

  const cached = new Map(
    cards.map((card) => [card.oracleId ?? card.name, tokenSources.get(card.faces)]),
  );
  const wanted = new Map(
    cards
      .filter((card) => !cached.get(card.oracleId ?? card.name))
      .map(({ oracleId, name }) => [
        oracleId ?? name,
        oracleId ? { oracle_id: oracleId } : { name: name.split(" // ")[0] ?? name },
      ]),
  );
  const sources = [
    ...[...cached.values()].filter(Boolean),
    ...(await read([...wanted.values()], 0, 0.7)),
  ];
  /** Pour chaque tirage ou nom de jeton demandé, les cartes qui le créent. */
  const makers = new Map<string, Set<string>>();
  const note = (token: string, maker: string) =>
    makers.set(token, (makers.get(token) ?? new Set()).add(maker));
  for (const raw of sources) {
    const parsed = v.safeParse(Parts, raw);
    if (!parsed.success) continue;
    const { all_parts, name } = parsed.output;
    for (const part of all_parts) if (isCandidate(part, name)) note(part.id, name);
  }
  const ids = [...makers.keys()];
  const linked = new Set(sources.flatMap(linkedNames));
  const names = new Set<string>();
  for (const raw of sources) {
    const rules = rulesText(raw);
    const maker = v.safeParse(Named, raw);
    if (!maker.success) continue;
    for (const [rule, name] of HELPERS) {
      if (!rule.test(rules)) continue;
      note(name, maker.output.name);
      if (!linked.has(name)) names.add(name);
    }
  }
  const tokens = new Map<string, DeckToken>();
  for (const raw of await read(
    [...ids.map((id) => ({ id })), ...[...names].map((name) => ({ name }))],
    0.7,
    1,
  )) {
    const found = isToken(raw) && toCard(raw);
    if (!found) continue;
    const { name, set, number } = found.card;
    const oracleId = found.oracleId ?? found.card.id;
    // Un même jeton a souvent plusieurs tirages : le premier trouvé suffit.
    const token = tokens.get(oracleId) ?? { name, set, number, oracleId, makers: [] };
    const more = [...(makers.get(v.parse(Identified, raw).id) ?? []), ...(makers.get(name) ?? [])];
    tokens.set(oracleId, { ...token, makers: [...new Set([...token.makers, ...more])] });
  }
  return [...tokens.values()];
}
