/** Les mots d'une langue pour lire un coût à voix haute. */
export type ManaWords = {
  /** W, U, B, R, G, C, S, L, D et HW. */
  symbols: Record<string, string>;
  generic: (amount: string) => string;
  life: string;
  or: string;
};

/** Lit les symboles dans l'ordre imprimé : « 3 génériques, noir, noir ». */
export function readMana(codes: string[], words: ManaWords): string {
  const readPart = (part: string) =>
    part === "P" ? words.life : (words.symbols[part] ?? words.generic(part));
  return codes.map((code) => code.split("/").map(readPart).join(` ${words.or} `)).join(", ");
}
