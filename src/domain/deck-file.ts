import { MAX_DECKLIST_CHARS } from "./decklist.ts";

export type DeckFileResult =
  { ok: true; text: string } | { ok: false; reason: "empty" | "tooLarge" | "notText" };

/** Lit les octets d'un fichier de liste, sans supposer son encodage. */
export function readDeckFile(bytes: Uint8Array): DeckFileResult {
  if (bytes.length === 0) return { ok: false, reason: "empty" };
  let text: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = new TextDecoder("utf-16le").decode(bytes.subarray(2));
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = new TextDecoder("utf-16be").decode(bytes.subarray(2));
  } else {
    // Hors UTF-16, un octet nul trahit une image ou un binaire, pas un texte.
    if (bytes.includes(0)) return { ok: false, reason: "notText" };
    const body =
      bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    } catch {
      // Dernier recours : Windows-1252, courant dans les fichiers anciens.
      text = new TextDecoder("windows-1252").decode(body);
    }
  }
  if (text.trim() === "") return { ok: false, reason: "empty" };
  if (text.length > MAX_DECKLIST_CHARS) return { ok: false, reason: "tooLarge" };
  return { ok: true, text };
}

/** Découpe une ligne CSV en respectant les guillemets et les séparateurs dedans. */
function splitCsvRow(row: string, separator: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < row.length; i += 1) {
    const char = row[i] as string;
    if (quoted) {
      if (char === '"' && row[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === separator) {
      cells.push(cell);
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell);
  return cells.map((value) => value.trim());
}

function findColumn(headers: string[], names: string[]): number {
  return headers.findIndex((header) => names.includes(header));
}

/**
 * Transforme un CSV à colonnes de quantité et de nom en lignes de liste.
 * Renvoie `null` si le texte n'est pas un tel CSV : l'appelant garde le texte brut.
 */
export function csvToDeckList(text: string): string | null {
  const rows = text.split(/\r\n|\n|\r/).filter((row) => row.trim() !== "");
  // Un tableur français écrit des points-virgules.
  const separator = rows[0]?.includes(",") ? "," : ";";
  const [header, ...data] = rows.map((row) => splitCsvRow(row, separator));
  if (!header || data.length === 0) return null;
  const headers = header.map((value) => value.toLowerCase());
  const quantityIndex = findColumn(headers, ["count", "quantity", "qty"]);
  const nameIndex = findColumn(headers, ["name", "card name", "card"]);
  if (quantityIndex < 0 || nameIndex < 0) return null;
  const editionIndex = findColumn(headers, ["edition", "set", "set code"]);
  const numberIndex = findColumn(headers, ["collector number", "collector no", "number"]);
  const lines: string[] = [];
  for (const row of data) {
    const name = row[nameIndex] ?? "";
    if (name === "") continue;
    const quantity = Number.parseInt(row[quantityIndex] ?? "", 10);
    const edition = editionIndex >= 0 ? (row[editionIndex] ?? "") : "";
    // Un nom d'extension entier, comme « Commander Masters », ne se lit pas dans une liste.
    const set = /^[a-z0-9]{2,6}$/i.test(edition) ? edition.toUpperCase() : "";
    const number = set && numberIndex >= 0 ? (row[numberIndex] ?? "") : "";
    lines.push(
      `${Number.isNaN(quantity) || quantity < 0 ? 1 : quantity} ${name}` +
        (set ? ` (${set})` : "") +
        (number ? ` ${number}` : ""),
    );
  }
  return lines.length > 0 ? lines.join("\n") : null;
}
