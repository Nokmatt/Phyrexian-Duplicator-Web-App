export type DeckSection =
  "main" | "commander" | "sideboard" | "companion" | "maybeboard" | "tokens";
export type DeckLine = {
  line: number;
  quantity: number;
  name: string;
  section: DeckSection;
  set?: string;
  number?: string;
};
export type DeckProblem = { line: number; text: string; reason: "quantity" | "name" };

const sectionKeywords: Record<string, DeckSection> = {
  commander: "commander",
  commanders: "commander",
  commandant: "commander",
  commandants: "commander",
  deck: "main",
  decks: "main",
  main: "main",
  mains: "main",
  mainboard: "main",
  mainboards: "main",
  companion: "companion",
  companions: "companion",
  compagnon: "companion",
  compagnons: "companion",
  sideboard: "sideboard",
  sideboards: "sideboard",
  réserve: "sideboard",
  réserves: "sideboard",
  maybeboard: "maybeboard",
  maybeboards: "maybeboard",
  token: "tokens",
  tokens: "tokens",
  jeton: "tokens",
  jetons: "tokens",
};

function matchSection(line: string): DeckSection | undefined {
  let candidate = line;
  if (candidate.startsWith("//")) candidate = candidate.slice(2).trim();
  // Le `:` peut suivre les crochets : `[Sideboard]:`, `[Deck (60)]:`.
  if (candidate.endsWith(":")) candidate = candidate.slice(0, -1).trim();
  if (candidate.startsWith("[") && candidate.endsWith("]"))
    candidate = candidate.slice(1, -1).trim();
  const match = candidate.match(/^([^\s()[\]:]+)(?:\s*\(\d+\))?$/);
  if (!match) return undefined;
  return sectionKeywords[(match[1] as string).toLowerCase()];
}

type Suffix = { name: string; set?: string; number?: string };

/** Retire, de la fin du nom, les marques et l'édition, dans l'ordre inverse de leur écriture. */
function stripSuffixes(rawName: string): Suffix {
  let name = rawName.trim();
  let set: string | undefined;
  let number: string | undefined;
  for (;;) {
    let next = name.replace(/\s*(\*F\*|\*E\*|\*Foil\*|\*Etched\*)$/i, "");
    if (next !== name) {
      name = next;
      continue;
    }
    next = name.replace(/\s*\^[^^]*\^$/, "");
    if (next !== name) {
      name = next;
      continue;
    }
    const paren = name.match(/^(.*?)\s*\(([^()]+)\)(?:\s+([A-Za-z0-9][A-Za-z0-9\-★]*))?$/);
    if (paren && (paren[2] as string).trim() !== "") {
      // Avec numéro, c'est une édition. Sans numéro, il faut un code en
      // majuscules (CMM), sinon la parenthèse fait partie du nom.
      if (paren[3] !== undefined || /^[A-Z0-9]{2,6}$/.test((paren[2] as string).trim())) {
        name = (paren[1] as string).trim();
        if (set === undefined) set = (paren[2] as string).trim().toLowerCase();
        if (number === undefined && paren[3] !== undefined) number = paren[3];
        continue;
      }
    }
    const bracket = name.match(/^(.*?)\s*\[([^\]]+)\]$/);
    if (bracket) {
      const inner = (bracket[2] as string).trim();
      if (/^[A-Z0-9]{2,6}$/.test(inner)) {
        // [CMM] : édition sans numéro. [Ramp] / [Commander{top}] : catégorie.
        name = (bracket[1] as string).trim();
        if (set === undefined) set = inner.toLowerCase();
      } else {
        name = (bracket[1] as string).trim();
      }
      continue;
    }
    break;
  }
  const result: Suffix = { name };
  if (set !== undefined) result.set = set;
  if (number !== undefined) result.number = number;
  return result;
}

export function parseDecklist(text: string): {
  entries: DeckLine[];
  problems: DeckProblem[];
} {
  const entries: DeckLine[] = [];
  const problems: DeckProblem[] = [];
  const lines = text.split(/\r?\n/);
  let currentSection: DeckSection = "main";

  for (let i = 0; i < lines.length; i++) {
    let rawLine = lines[i] as string;
    const lineNo = i + 1;
    if (i === 0) rawLine = rawLine.replace(/^\uFEFF/, "");
    rawLine = rawLine.replace(/\u00A0/g, " ");
    const line = rawLine.trim();
    if (line === "") continue;

    const section = matchSection(line);
    if (section !== undefined) {
      currentSection = section;
      continue;
    }
    if (/^(#|\/\/).*/.test(line)) continue;

    // Fraction ou quantité négative : erreur de quantité, jamais un nom.
    if (/^[+-]?\d+\.\d+(?:\s|$)/.test(line) || /^-\d+(?:\s|$)/.test(line)) {
      problems.push({ line: lineNo, text: rawLine, reason: "quantity" });
      continue;
    }

    // Quantité : 1 à 3 chiffres, suivis d'un espace, d'un `x` ou de la fin.
    // `+2 …` et un nombre à 4 chiffres (`1996 …`) restent des noms entiers.
    const xMatch = line.match(/^(-?\d{1,3})x(.*)$/i);
    const spacedMatch = line.match(/^(-?\d{1,3})\s+(.*)$/);
    const bareMatch = line.match(/^(-?\d{1,3})$/);
    let quantity = 1;
    let rawName = line;
    const quantityMatch = xMatch ?? spacedMatch ?? bareMatch;
    if (quantityMatch) {
      quantity = parseInt(quantityMatch[1] as string, 10);
      // `bareMatch` (quantité seule) n'a pas de groupe 2 : le nom est vide.
      rawName = (quantityMatch[2] ?? "").trim();
    }

    const { name, set, number } = stripSuffixes(rawName);

    // La borne d'abord : `501` seul est une erreur de quantité, pas de nom.
    if (quantity < 0 || quantity > 500) {
      problems.push({ line: lineNo, text: rawLine, reason: "quantity" });
      continue;
    }
    if (name === "") {
      problems.push({ line: lineNo, text: rawLine, reason: "name" });
      continue;
    }

    const entry: DeckLine = { line: lineNo, quantity, name, section: currentSection };
    if (set !== undefined) entry.set = set;
    if (number !== undefined) entry.number = number;
    entries.push(entry);
  }

  return { entries, problems };
}
