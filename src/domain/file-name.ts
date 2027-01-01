/** Refusés par Windows comme nom de fichier, quelle que soit l'extension. */
const RESERVED = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const FORBIDDEN = /[\\/:*?"<>|\p{Cc}]+/gu;
const MAX_BASE = 80;

const trimEnd = (name: string) => name.replace(/[. ]+$/, "");

/** Le nom de la carte, accepté par tous les appareils. `suffix` distingue le verso, même d'un nom très long. */
export function cardFileName(name: string, extension: string, suffix = ""): string {
  const end = suffix && ` ${suffix}`;
  const clean = trimEnd(name.replace(FORBIDDEN, " ").replace(/\s+/g, " ").trim());
  const safe = clean === "" ? "carte" : RESERVED.test(clean) ? `carte ${clean}` : clean;
  // Par signe entier : un emoji coupé en deux rendrait le nom illisible.
  const short = trimEnd([...safe].slice(0, MAX_BASE - end.length).join(""));
  return `${short}${end}.${extension}`;
}
