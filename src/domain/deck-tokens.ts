import type { Card } from "./card.ts";
import type { DeckLine } from "./decklist.ts";

/** Un jeton créé par une carte du deck, désigné par un de ses tirages. */
export type DeckToken = { name: string; set: string; number: string; oracleId: string };

/** Les jetons que le deck n'a pas encore. */
export function missingTokens(
  tokens: readonly DeckToken[],
  entries: ReadonlyArray<{ line: DeckLine; card: Card | null }>,
): DeckToken[] {
  const present = entries.filter(({ line }) => line.section === "tokens");
  return tokens.filter(
    (token) =>
      !present.some(({ card, line }) =>
        // Sans identifiant, seul le nom reste pour reconnaître le jeton.
        card?.oracleId
          ? card.oracleId === token.oracleId
          : (card?.name ?? line.name).toLowerCase() === token.name.toLowerCase(),
      ),
  );
}

const tokenLine = ({ name, set, number }: DeckToken) =>
  `1 ${name} (${set.toUpperCase()}) ${number}`;

/** La liste, suivie d'une section de jetons. */
export const appendTokens = (text: string, tokens: readonly DeckToken[]): string =>
  tokens.length === 0 ? text : `${text.trimEnd()}\n\nTokens\n${tokens.map(tokenLine).join("\n")}`;
