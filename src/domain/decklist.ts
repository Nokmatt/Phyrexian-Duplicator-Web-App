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
export type DeckProblem = {
  line: number;
  text: string;
  reason: "quantity" | "name" | "limitText" | "limitLine";
};

export const MAX_DECKLIST_CHARS = 1_000_000;
export const MAX_DECKLIST_LINE_CHARS = 500;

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

export function matchSection(line: string): DeckSection | undefined {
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

/**
 * La carte écrite après « //commander » sur la même ligne. « // Commander … » avec une espace
 * peut être une remarque : il y faut alors un deux-points ou une quantité.
 */
export function markedCommander(line: string): string | undefined {
  return line.match(
    /^\/\/(?:(?:commander|commandant)\s*:?\s+|\s*(?:commander|commandant)(?:\s*:\s*|\s+(?=\d)))(\S.*)$/i,
  )?.[1];
}

/** Une carte rangée par son site dans la catégorie « Commander ». */
const COMMANDER_CATEGORY = /\[(?:commander|commandant)s?(?:\{[^}]*\})?\s*[,\]]/i;

/** Un deck a un commandant, ou deux partenaires. */
const MAX_COMMANDERS = 2;

/** Pourquoi ce « nom » est introuvable : un lien, ou plusieurs cartes sur la même ligne. */
export function misreadLine(name: string): "link" | "several" | null {
  if (/https?:\/\//i.test(name)) return "link";
  return /\p{L}\S*\s+(?:[,;+]\s*)?\d{1,3}x?\s+\p{L}/u.test(name) ? "several" : null;
}

type Suffix = { name: string; set?: string; number?: string };

/** Retire, de la fin du nom, les marques et l'édition, dans l'ordre inverse de leur écriture. */
function stripSuffixes(rawName: string): Suffix {
  let name = rawName.trim();
  let set: string | undefined;
  let number: string | undefined;
  for (;;) {
    let next = name
      .replace(/\s*(\*F\*|\*E\*|\*Foil\*|\*Etched\*)$/i, "")
      .replace(/\s*\(\s*Foil\s*\)$/i, "");
    if (next !== name) {
      name = next;
      continue;
    }
    next = name.replace(/\s*\^[^^]*\^$/, "");
    if (next !== name) {
      name = next;
      continue;
    }
    const paren = name.match(/^(.*?)\s*\(([^()]+)\)(?:\s+([A-Za-z0-9][A-Za-z0-9\-★†Φ]*))?$/);
    if (paren && (paren[2] as string).trim() !== "") {
      // Avec numéro, c'est une édition. Sans numéro, il faut un code tout en majuscules
      // ou tout en minuscules : « Hazmat Suit (Used) » est un nom entier.
      if (
        paren[3] !== undefined ||
        /^(?:[A-Z0-9]{2,6}|[a-z0-9]{2,6})$/.test((paren[2] as string).trim())
      ) {
        name = (paren[1] as string).trim();
        if (set === undefined) set = (paren[2] as string).trim().toLowerCase();
        if (number === undefined && paren[3] !== undefined)
          number = (paren[3] as string).replace(/[†Φ]+$/, "");
        continue;
      }
    }
    const bracketNumber = name.match(/^(.*?)\s*\[([^\]]+)\]\s+([A-Za-z0-9][A-Za-z0-9\-★†Φ]*)$/);
    if (bracketNumber) {
      const inner = (bracketNumber[2] as string).trim();
      if (/^[A-Z0-9]{2,6}$/.test(inner)) {
        name = (bracketNumber[1] as string).trim();
        if (set === undefined) set = inner.toLowerCase();
        if (number === undefined) number = (bracketNumber[3] as string).replace(/[†Φ]+$/, "");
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
  /** Les cartes sous le titre « Commandant » en cours, et combien sont avant la ligne vide. */
  let titled: DeckLine[] = [];
  let beforeBlank: number | undefined;
  // Sans titre « Deck » ensuite, toute la liste suivrait : seules les premières cartes comptent.
  const closeCommanders = () => {
    if (titled.length > MAX_COMMANDERS) {
      const kept = beforeBlank !== undefined && beforeBlank <= MAX_COMMANDERS ? beforeBlank : 1;
      for (const entry of titled.slice(kept)) entry.section = "main";
    }
    titled = [];
    beforeBlank = undefined;
  };
  if (text.length > MAX_DECKLIST_CHARS) {
    return { entries, problems: [{ line: 1, text: "", reason: "limitText" }] };
  }
  const lines = text.split(/\r?\n/);
  let currentSection: DeckSection = "main";

  let headerChecked = false;
  for (let i = 0; i < lines.length; i++) {
    let rawLine = lines[i] as string;
    const lineNo = i + 1;
    // Une ligne d'espaces est vide : l'ignorer avant la borne et les regex.
    if (rawLine.replace(/\u00A0/g, " ").trim() === "") {
      if (titled.length > 0) beforeBlank ??= titled.length;
      continue;
    }
    // Couper avant toute expression régulière : le temps reste borné.
    if (rawLine.length > MAX_DECKLIST_LINE_CHARS) {
      problems.push({ line: lineNo, text: "", reason: "limitLine" });
      continue;
    }
    if (i === 0) rawLine = rawLine.replace(/^\uFEFF/, "");
    rawLine = rawLine.replace(/\u00A0/g, " ");
    const line = rawLine.trim();
    if (line === "") continue;
    // En-tête Arena : « About » suivi de « Name … », en tête de texte seulement.
    if (!headerChecked && entries.length === 0 && problems.length === 0) {
      headerChecked = true;
      if (line.toLowerCase() === "about") {
        for (let j = i + 1; j < lines.length; j++) {
          const nextLine = (lines[j] as string).replace(/\u00A0/g, " ").trim();
          if (nextLine === "") continue;
          if (/^name(?:\s|$)/i.test(nextLine)) i = j;
          break;
        }
        continue;
      }
    }

    const section = matchSection(line);
    if (section !== undefined) {
      closeCommanders();
      currentSection = section;
      continue;
    }
    const marked = markedCommander(line);
    if (marked === undefined && /^(#|\/\/).*/.test(line)) continue;

    let sectionOverride: DeckSection | undefined;
    const sbPrefix = (marked ?? line).match(/^(?:SB|Sideboard):\s*(.+)$/i);
    let effectiveLine = marked ?? line;
    if (sbPrefix) {
      sectionOverride = "sideboard";
      effectiveLine = sbPrefix[1] as string;
    }
    if (marked !== undefined || (currentSection === "main" && COMMANDER_CATEGORY.test(line)))
      sectionOverride = "commander";
    // Fraction ou quantité négative : erreur de quantité, jamais un nom.
    if (/^[+-]?\d+\.\d+(?:\s|$)/.test(effectiveLine) || /^-\d+(?:\s|$)/.test(effectiveLine)) {
      problems.push({ line: lineNo, text: rawLine, reason: "quantity" });
      continue;
    }

    // Quantité : 1 à 3 chiffres, suivis d'un espace, d'un `x` ou de la fin.
    // `+2 …` et un nombre à 4 chiffres (`1996 …`) restent des noms entiers.
    const xMatch = effectiveLine.match(/^(-?\d{1,3})x(.*)$/i);
    const spacedMatch = effectiveLine.match(/^(-?\d{1,3})\s+(.*)$/);
    const bareMatch = effectiveLine.match(/^(-?\d{1,3})$/);
    let quantity = 1;
    let rawName = effectiveLine;
    const quantityMatch = xMatch ?? spacedMatch ?? bareMatch;
    if (quantityMatch) {
      quantity = parseInt(quantityMatch[1] as string, 10);
      // `bareMatch` (quantité seule) n'a pas de groupe 2 : le nom est vide.
      rawName = (quantityMatch[2] ?? "").trim();
      // « 2 X Island » / « 2 x Island » : le second x marque la quantité, pas le nom.
      if (spacedMatch) rawName = rawName.replace(/^[xX]\s+/, "");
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

    const entry: DeckLine = {
      line: lineNo,
      quantity,
      name,
      section: sectionOverride ?? currentSection,
    };
    if (set !== undefined) entry.set = set;
    if (number !== undefined) entry.number = number;
    entries.push(entry);
    if (currentSection === "commander" && !sectionOverride) titled.push(entry);
  }
  closeCommanders();

  return { entries, problems };
}
