/** Un coût écrit par Scryfall : des symboles entre accolades, sans rien d'autre. */
export const MANA_COST_PATTERN = /^(?:\{[A-Z0-9/]{1,8}\}){0,40}$/;

/** Les symboles qui ont un dessin dans `public/mana/`, écrits sans barre. */
const DRAWN = new Set(
  (
    "X Y Z 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 1000000 W U B R G C S L D HW " +
    "WU WB BR BG UB UR RG RW GW GU CW CU CB CR CG 2W 2U 2B 2R 2G " +
    "WP UP BP RP GP CP GUP GWP"
  ).split(" "),
);

/** `code` garde la barre (« W/U ») ; `file` est le nom du dessin, absent s'il n'existe pas. */
export type ManaSymbol = { code: string; file: string | null };

/** Dans l'ordre imprimé, répétitions comprises. Un coût mal écrit rend `null`. */
export function parseManaCost(cost: string): ManaSymbol[] | null {
  if (!MANA_COST_PATTERN.test(cost)) return null;
  return [...cost.matchAll(/\{([^}]+)\}/g)].map(([, code = ""]) => {
    const name = code.replaceAll("/", "");
    return { code, file: DRAWN.has(name) ? `${name}.svg` : null };
  });
}

/** « 2rr », « 2 R R » ou « {2}{R}{R} » donnent la même chose. Une saisie impossible rend `null`. */
export function readCost(raw: string): string | null {
  const text = raw.toUpperCase().replace(/\s+/g, "");
  const cost = text.includes("{")
    ? text
    : (text.match(/[0-9WUBRGCSP]\/[WUBRGCP](?:\/P)?|\d+|[A-Z]|./g) ?? [])
        .map((each) => `{${each}}`)
        .join("");
  const symbols = parseManaCost(cost);
  return symbols?.every(({ file }) => file) ? cost : null;
}
