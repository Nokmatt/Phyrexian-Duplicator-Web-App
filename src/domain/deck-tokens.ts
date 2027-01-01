import type { Card } from "./card.ts";
import type { DeckLine } from "./decklist.ts";

/** Un jeton créé par une carte du deck, désigné par un de ses tirages. */
export type DeckToken = {
  name: string;
  set: string;
  number: string;
  oracleId: string;
  /** Les cartes du deck qui le créent, par leur nom anglais. */
  makers: string[];
};

type Entry = { line: DeckLine; card: Card | null };

const holds = ({ card, line }: Entry, token: DeckToken): boolean =>
  line.section === "tokens" &&
  // Sans identifiant, seul le nom reste pour reconnaître le jeton.
  (card?.oracleId
    ? card.oracleId === token.oracleId
    : (card?.name ?? line.name).toLowerCase() === token.name.toLowerCase());

/** Les jetons que le deck n'a pas encore. */
export function missingTokens(
  tokens: readonly DeckToken[],
  entries: readonly Entry[],
): DeckToken[] {
  return tokens.filter((token) => !entries.some((entry) => holds(entry, token)));
}

/** Chaque jeton du deck retient les cartes qui le créent. */
export const withMakers = <E extends Entry>(entries: readonly E[], tokens: readonly DeckToken[]) =>
  entries.map((entry): E & { makers?: string[] } => {
    const token = tokens.find((each) => holds(entry, each));
    return token ? { ...entry, makers: token.makers } : entry;
  });

const tokenLine = ({ name, set, number }: DeckToken) =>
  `1 ${name} (${set.toUpperCase()}) ${number}`;

/** La liste, suivie d'une section de jetons. */
export const appendTokens = (text: string, tokens: readonly DeckToken[]): string =>
  tokens.length === 0 ? text : `${text.trimEnd()}\n\nTokens\n${tokens.map(tokenLine).join("\n")}`;
