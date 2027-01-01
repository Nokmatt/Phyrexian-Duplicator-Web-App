import * as v from "valibot";
import { aidePath, isAideRemote } from "../domain/aide-path.ts";
import { type DeckLink, type ListedCard, writeDecklist } from "../domain/deck-link.ts";
import type { DeckSection } from "../domain/decklist.ts";
import { hasAide } from "./gatherer.ts";

/** En ligne, l'aide peut dormir : son réveil prend jusqu'à une minute. */
const TIMEOUT_MS = isAideRemote ? 90_000 : 30_000;

export type DeckLinkReason = "helper" | "missing" | "refused" | "down" | "malformed";

export class DeckLinkError extends Error {
  reason: DeckLinkReason;
  constructor(reason: DeckLinkReason, cause?: unknown) {
    super(`Deck non lu : ${reason}`, { cause });
    this.name = "DeckLinkError";
    this.reason = reason;
  }
}

const Quantity = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(500));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(300), v.regex(/^[^\r\n]+$/));
const Code = v.optional(v.nullable(v.pipe(v.string(), v.maxLength(20))));

const Archidekt = v.object({
  categories: v.array(
    v.object({ name: v.string(), isPremier: v.boolean(), includedInDeck: v.boolean() }),
  ),
  cards: v.array(
    v.object({
      quantity: Quantity,
      categories: v.nullable(v.array(v.string())),
      companion: v.optional(v.nullable(v.boolean())),
      deletedAt: v.optional(v.nullable(v.string())),
      card: v.object({
        collectorNumber: Code,
        edition: v.object({ editioncode: Code }),
        oracleCard: v.object({ name: Name, layout: v.string() }),
      }),
    }),
  ),
});
const TOKEN_LAYOUTS = new Set(["token", "double_faced_token", "emblem"]);

function readArchidekt(body: unknown): ListedCard[] {
  const { categories, cards } = v.parse(Archidekt, body);
  const byName = new Map(categories.map((category) => [category.name, category]));
  return cards
    .filter(({ deletedAt }) => !deletedAt)
    .map(({ quantity, categories: names, companion, card }) => {
      // La première catégorie décide, comme sur le site.
      const name = names?.[0] ?? "";
      const category = byName.get(name);
      const section: DeckSection = TOKEN_LAYOUTS.has(card.oracleCard.layout)
        ? "tokens"
        : category?.isPremier
          ? "commander"
          : category && !category.includedInDeck
            ? "maybeboard"
            : companion
              ? "companion"
              : name.toLowerCase() === "sideboard"
                ? "sideboard"
                : "main";
      return {
        quantity,
        name: card.oracleCard.name,
        section,
        set: card.edition.editioncode ?? undefined,
        number: card.collectorNumber ?? undefined,
      };
    });
}

const Moxfield = v.object({
  boards: v.record(
    v.string(),
    v.object({
      cards: v.record(
        v.string(),
        v.object({ quantity: Quantity, card: v.object({ name: Name, set: Code, cn: Code }) }),
      ),
    }),
  ),
});
const MOXFIELD_SECTIONS: Record<string, DeckSection> = {
  commanders: "commander",
  companions: "companion",
  sideboard: "sideboard",
  maybeboard: "maybeboard",
  tokens: "tokens",
};

function readMoxfield(body: unknown): ListedCard[] {
  return Object.entries(v.parse(Moxfield, body).boards).flatMap(([board, { cards }]) =>
    Object.values(cards).map(({ quantity, card }) => ({
      quantity,
      name: card.name,
      section: MOXFIELD_SECTIONS[board] ?? "main",
      set: card.set ?? undefined,
      number: card.cn ?? undefined,
    })),
  );
}

const Edhrec = v.object({
  deck: v.object({
    commander: v.array(Name),
    cards: v.record(v.string(), v.array(v.tuple([Name, Quantity]))),
  }),
});

function readEdhrec(body: unknown): ListedCard[] {
  const { commander, cards } = v.parse(Edhrec, body).deck;
  return [
    ...commander.map((name) => ({ quantity: 1, name, section: "commander" as const })),
    ...Object.values(cards)
      .flat()
      .map(([name, quantity]) => ({ quantity, name, section: "main" as const })),
  ];
}

let moxfieldAnswer: Promise<boolean> | null = null;
/** L'aide peut-elle lire Moxfield ? Oui avec sa clé, ou avec l'application Python du PC. */
export function canReadMoxfield(send: typeof fetch = fetch): Promise<boolean> {
  moxfieldAnswer ??= send(aidePath("deck/moxfield"), { signal: AbortSignal.timeout(TIMEOUT_MS) })
    .then(async (response) => response.ok && (await response.json()).lecture === true)
    .catch(() => {
      moxfieldAnswer = null;
      return false;
    });
  return moxfieldAnswer;
}

const READERS = { archidekt: readArchidekt, moxfield: readMoxfield, edhrec: readEdhrec };

/** Lit un deck public et l'écrit comme une liste. EDHREC se lit sans l'aide locale. */
export async function readDeckLink(
  link: DeckLink,
  options: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<string> {
  const send = options.fetch ?? fetch;
  // En ligne, on demande le deck sans détour : une aide endormie peut répondre au deuxième essai.
  if (link.site !== "edhrec" && !isAideRemote && !(await hasAide({ fetch: send })))
    throw new DeckLinkError("helper");
  const url =
    link.site === "edhrec"
      ? `https://json.edhrec.com/pages/average-decks/${link.path}.json`
      : aidePath(`deck/${link.site}/${link.id}`);
  let response: Response;
  let body: unknown;
  try {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    response = await send(url, {
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
    if (response.ok) body = await response.json();
  } catch (cause) {
    throw new DeckLinkError(cause instanceof SyntaxError ? "malformed" : "down", cause);
  }
  // EDHREC répond 403 pour une page qui n'existe pas.
  if (response.status === 404 || (link.site === "edhrec" && response.status === 403))
    throw new DeckLinkError("missing");
  if (response.status === 403) throw new DeckLinkError("refused");
  if (!response.ok) throw new DeckLinkError("down");
  let cards: ListedCard[];
  try {
    cards = READERS[link.site](body);
  } catch (cause) {
    throw new DeckLinkError("malformed", cause);
  }
  const text = writeDecklist(cards);
  if (text === "") throw new DeckLinkError("missing");
  return text;
}
