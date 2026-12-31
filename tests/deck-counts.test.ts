import { expect, it } from "vitest";
import { parseDecklist } from "../src/domain/decklist.ts";
import { deckCounts } from "../src/domain/project.ts";

it("compte les cartes, celles en plusieurs exemplaires et les jetons à part", () => {
  const { entries } = parseDecklist(
    "1 Sol Ring\n30 Island\n1 Opt (XLN) 65\n1 Opt (ELD) 59\n\nSideboard\n2 Duress\n\nTokens\n3 Treasure",
  );
  expect(deckCounts(entries.map((line) => ({ line, card: null })))).toEqual({
    cards: 35,
    multiples: 3,
    tokens: 3,
  });
});
