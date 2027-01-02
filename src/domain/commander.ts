import { type DeckLine, markedCommander, matchSection, parseDecklist } from "./decklist.ts";

/** Le signe que la personne peut aussi écrire elle-même, juste avant le nom. */
const MARK = "//commander ";

/**
 * Écrit dans la liste quelles lignes sont des commandants, et elles seules.
 * Aucune ligne ne bouge : les cartes gardent leur numéro, donc leurs visuels.
 */
export function markCommanders(text: string, lines: readonly number[]): string {
  return text
    .split(/(\r?\n)/)
    .map((part, index) => {
      if (index % 2 === 1) return part;
      const bare = markedCommander(part.trim()) ?? part;
      // Un ancien titre « Commandant » : ses cartes rejoignent le deck.
      if (matchSection(bare.trim()) === "commander") return "Deck";
      const plain = bare.replace(CATEGORY, "");
      return lines.includes(index / 2 + 1) ? MARK + plain.trim() : plain;
    })
    .join("");
}
const CATEGORY = /\s*\[(?:commander|commandant)s?(?:\{[^}]*\})?\s*(?:,[^\]]*)?\]/i;

type Deck<E> = { text: string; entries: E[] };

/** Le deck avec ces cartes pour commandants. Une liste modifiée depuis garde ses changements. */
export function withCommanders<E extends { line: DeckLine }>(
  { text, entries }: Deck<E>,
  lines: readonly number[],
): Deck<E> {
  const key = ({ name, set, number, section }: DeckLine) => [name, set, number, section].join("|");
  const before = parseDecklist(text).entries;
  const written = entries.map(({ line }) => {
    const same = before.filter((each) => key(each) === key(line));
    return (same.find((each) => each.line === line.line) ?? same[0])?.line;
  });
  const wanted = written.filter(
    (at, index): at is number =>
      at !== undefined && lines.includes(entries[index]?.line.line ?? -1),
  );
  const marked = markCommanders(text, wanted);
  const sections = new Map(
    parseDecklist(marked).entries.map(({ line, section }) => [line, section]),
  );
  return {
    text: marked,
    entries: entries.map((entry, index) => {
      const at = written[index];
      const known = at === undefined ? undefined : sections.get(at);
      const left = entry.line.section === "commander" ? "main" : entry.line.section;
      const section = lines.includes(entry.line.line) ? "commander" : (known ?? left);
      return section === entry.line.section
        ? entry
        : { ...entry, line: { ...entry.line, section } };
    }),
  };
}

type Candidate = {
  line: Pick<DeckLine, "line" | "name" | "section">;
  card: { name: string; typeLine?: string | undefined } | null;
};
/** Une créature légendaire ; les autres cartes restent possibles, mais plus bas dans la liste. */
export const canLead = ({ card }: Candidate): boolean =>
  /\blegendary\b.*\bcreature\b/i.test(card?.typeLine ?? "");

/** Les cartes à proposer : les créatures légendaires d'abord, puis l'ordre alphabétique. */
export function commanderChoices<E extends Candidate>(entries: readonly E[]): E[] {
  const nameOf = ({ card, line }: E) => card?.name ?? line.name;
  return entries
    .filter(({ line }) => line.section !== "tokens")
    .sort(
      (a, b) =>
        Number(canLead(b)) - Number(canLead(a)) ||
        nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: "base" }),
    );
}
