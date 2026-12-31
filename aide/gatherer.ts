export type GathererPrinting = {
  id: string;
  name: string;
  oracleName: string;
  set: string;
  setName: string;
  number: string;
  lang: "fr" | "en";
  releasedAt: string;
  /** Une image par face : fichier de la route `/aide/gatherer/image/`, comme « medium/ABC….png ». */
  faces: { name: string; file: string }[];
};

const IMAGE_PATTERN =
  /^https:\/\/gatherer-static\.wizards\.com\/Cards\/medium\/([0-9a-fA-F]{64})\.png$/;
const PUSH_MARKER = "self.__next_f.push(";
const CARD_START = '{"resourceId":';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/** Fin de l'accolade ouvrante à `start`, en comptant les accolades hors des chaînes. */
function findObjectEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (char === "\\") {
        index += 1;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** Fin du tableau JSON commençant à `start` (premier `[`), hors des chaînes. */
function findArrayEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (char === "\\") {
        index += 1;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === "[") {
      depth += 1;
    } else if (char === "]") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** Concatène, dans l'ordre, les textes des appels `self.__next_f.push([1, "…"])`. */
function extractPayload(html: string): string {
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < html.length) {
    const marker = html.indexOf(PUSH_MARKER, cursor);
    if (marker === -1) break;
    const arrayStart = html.indexOf("[", marker + PUSH_MARKER.length);
    if (arrayStart === -1) break;
    const arrayEnd = findArrayEnd(html, arrayStart);
    if (arrayEnd === -1) {
      cursor = arrayStart + 1;
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(html.slice(arrayStart, arrayEnd + 1));
      if (Array.isArray(parsed) && typeof parsed[1] === "string") {
        chunks.push(parsed[1]);
      }
    } catch {
      // Push abîmé : on saute ce seul appel, les autres restent lisibles.
    }
    cursor = arrayEnd + 1;
  }
  return chunks.join("");
}

function imageFile(imageUrls: unknown): string | null {
  if (!isRecord(imageUrls)) return null;
  const url = asString(imageUrls.default);
  if (url === null) return null;
  const match = IMAGE_PATTERN.exec(url);
  return match?.[1] === undefined ? null : `medium/${match[1]}.png`;
}

function language(langCode: string): "fr" | "en" | null {
  const code = langCode.toLowerCase();
  if (code.startsWith("fr")) return "fr";
  if (code.startsWith("en")) return "en";
  return null;
}

function toPrinting(raw: unknown): GathererPrinting | null {
  if (!isRecord(raw)) return null;
  const id = asString(raw.resourceId);
  const name = asString(raw.instanceName);
  const oracleName = asString(raw.oracleName);
  const set = asString(raw.setCode);
  const setName = asString(raw.setName);
  const number = asString(raw.cardNumber);
  const langCode = asString(raw.languageCode);
  const released = asString(raw.setReleaseDate);
  const firstFile = imageFile(raw.imageUrls);
  if (
    id === null ||
    name === null ||
    oracleName === null ||
    set === null ||
    setName === null ||
    number === null ||
    langCode === null ||
    released === null ||
    released.length < 10 ||
    firstFile === null
  ) {
    return null;
  }
  const lang = language(langCode);
  if (lang === null) return null;
  const faces: { name: string; file: string }[] = [{ name, file: firstFile }];
  // Le type est dans `compositeCard` : « Split » et « Adventure » restent une seule face imprimée.
  if (isRecord(raw.compositeCard) && raw.compositeCard.compositeType === "Doublefaced") {
    const secondName = asString(raw.compositeCard.instanceName);
    const secondFile = imageFile(raw.compositeCard.imageUrls);
    if (secondName !== null && secondFile !== null) {
      faces.push({ name: secondName, file: secondFile });
    }
  }
  return {
    id,
    name,
    oracleName,
    set,
    setName,
    number,
    lang,
    releasedAt: released.slice(0, 10),
    faces,
  };
}

export function readPrintings(html: string): GathererPrinting[] {
  if (typeof html !== "string") return [];
  const payload = extractPayload(html);
  const printings: GathererPrinting[] = [];
  const seen = new Set<string>();
  let cursor = 0;
  while (cursor < payload.length) {
    const start = payload.indexOf(CARD_START, cursor);
    if (start === -1) break;
    const end = findObjectEnd(payload, start);
    if (end === -1) break;
    try {
      const printing = toPrinting(JSON.parse(payload.slice(start, end + 1)));
      if (printing !== null && !seen.has(printing.id)) {
        seen.add(printing.id);
        printings.push(printing);
      }
    } catch {
      // Objet abîmé : on continue après sa fin supposée.
    }
    cursor = end + 1;
  }
  return printings;
}

export function readTotalPages(html: string): number {
  if (typeof html !== "string") return 1;
  const match =
    /"totalPages":\s*(\d+)/.exec(extractPayload(html)) ?? /"totalPages":\s*(\d+)/.exec(html);
  if (match === null) return 1;
  const pages = Number(match[1]);
  return Number.isInteger(pages) && pages >= 1 ? pages : 1;
}
