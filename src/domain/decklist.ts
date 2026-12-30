export type DeckSection = "main" | "commander" | "sideboard";
export type DeckLine = { line: number; quantity: number; name: string; section: DeckSection };
export type DeckProblem = { line: number; text: string; reason: "quantity" | "name" };

/**
 * Parse a decklist text into structured entries and problems.
 *
 * Rules (see ticket):
 * - Empty lines, lines starting with `//` or `#` are ignored.
 * - Lines that contain only a section keyword (Commander, Commandant, Deck, Main, Sideboard, Réserve)
 *   optionally followed by `:` change the current section and do not produce an entry.
 * - A card line may start with an optional quantity (`<number>` or `<number>x`).
 *   If omitted, quantity defaults to 1.
 * - Quantity must be between 1 and 500 inclusive; otherwise a problem is recorded.
 * - If a quantity is provided but the name part is missing, a problem is recorded.
 * - Names may contain any characters; trailing "(CMM) 123" or "(CMM) 123 *F*" is removed.
 * - Lines are numbered starting at 1.
 * - BOM (\uFEFF) and non‑breaking spaces (\u00A0) are tolerated.
 */
export function parseDecklist(text: string): {
  entries: DeckLine[];
  problems: DeckProblem[];
} {
  const entries: DeckLine[] = [];
  const problems: DeckProblem[] = [];
  const sectionKeywords: Record<string, DeckSection> = {
    commander: "commander",
    commandant: "commander",
    deck: "main",
    main: "main",
    sideboard: "sideboard",
    réserve: "sideboard",
  };

  const lines = text.split(/\r?\n/);
  let currentSection: DeckSection = "main";

  for (let i = 0; i < lines.length; i++) {
    let rawLine = lines[i] as string;
    const lineNo = i + 1;
    // Remove BOM from first line
    if (i === 0) {
      rawLine = rawLine.replace(/^\uFEFF/, "");
    }
    // Replace NBSP with normal space
    rawLine = rawLine.replace(/\u00A0/g, " ");
    const line = rawLine.trim();
    if (line === "") continue;
    if (/^(\/\/|#).*/.test(line)) continue;

    // Section change?
    const sectionMatch = line.match(/^(Commander|Commandant|Deck|Main|Sideboard|Réserve)\s*:?$/i);
    if (sectionMatch) {
      const key = (sectionMatch[1] as string).toLowerCase();
      currentSection = sectionKeywords[key] as DeckSection;
      continue;
    }

    // Parse quantity and name
    const cardMatch = line.match(/^([+-]?\d+)(x)?\s*(.*)$/i);
    let quantity: number;
    let name: string;
    if (cardMatch) {
      quantity = parseInt(cardMatch[1] as string, 10);
      name = (cardMatch[3] as string).trim();
    } else {
      quantity = 1;
      name = line;
    }

    // Strip trailing (CMM) 123 or (CMM) 123 *F*
    name = name.replace(/\s+\([^)]+\)\s*\d+(\s+\*F\*)?\s*$/i, "");

    // Validate name
    if (name === "") {
      problems.push({ line: lineNo, text: rawLine as string, reason: "name" });
      continue;
    }

    // Validate quantity
    if (quantity < 1 || quantity > 500) {
      problems.push({ line: lineNo, text: rawLine as string, reason: "quantity" });
      continue;
    }

    entries.push({ line: lineNo, quantity, name, section: currentSection });
  }

  return { entries, problems };
}
