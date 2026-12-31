import { type DeckLine, parseDecklist } from "./decklist.ts";

/** Retire la ligne `line` (numérotée à partir de 1) sans toucher aux autres. */
export function removeLine(text: string, line: number): string {
  const parts = text.split(/(\r?\n)/);
  const index = (line - 1) * 2;
  if (line < 1 || index >= parts.length || parts[index] === undefined) return text;
  // La ligne est suivie de son séparateur, sauf la dernière : on enlève l'un des deux.
  if (parts[index + 1] !== undefined) {
    parts.splice(index, 2);
  } else {
    parts.splice(index - 1, 2);
  }
  return parts.join("");
}

/** Où cette carte est écrite dans une liste modifiée depuis ; rien si sa ligne a changé. */
export function findLine(text: string, wanted: DeckLine): number | undefined {
  const key = ({ name, set, number, section }: DeckLine) => [name, set, number, section].join("|");
  const same = parseDecklist(text).entries.filter((line) => key(line) === key(wanted));
  return (same.find(({ line }) => line === wanted.line) ?? same[0])?.line;
}
