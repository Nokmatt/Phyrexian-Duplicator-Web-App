import * as v from "valibot";
import type { Card } from "../domain/card.ts";
import { nameWords, rankByName } from "../domain/closest-name.ts";
import { createClient, type LookupOptions, toCard } from "./scryfall.ts";

/** Une carte proposée : son nom dans la langue où il a été reconnu, et son nom anglais. */
export type NamedCard = { card: Card; name: string; names: string[] };

const Named = v.object({ name: v.pipe(v.string(), v.minLength(1)) });
/** Un nom lu ou écrit de travers : Scryfall retrouve la carte la plus proche, ou dit qu'il hésite. */
export async function nearestName(name: string, options: LookupOptions): Promise<string | null> {
  const url = `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(name)}`;
  const response = await (options.fetch ?? fetch)(
    url,
    options.signal ? { signal: options.signal } : {},
  );
  if (!response.ok) return null;
  const parsed = v.safeParse(Named, await response.json());
  return parsed.success ? parsed.output.name : null;
}

const MOST = 8;
/** Un seul mot juste donne des centaines de cartes, rangées par nom anglais. */
const MOST_PAGES = 4;

/**
 * Les cartes dont le nom, français ou anglais, contient tous ces mots, même commencés.
 * `isDeep` : si rien ne convient, accepte aussi une faute de frappe.
 */
export async function searchCards(
  typed: string,
  { isDeep = false, ...options }: LookupOptions & { isDeep?: boolean } = {},
): Promise<NamedCard[]> {
  const request = createClient(options);
  const ask = async (names: string, pages = 1) => {
    const params = new URLSearchParams({
      unique: "cards",
      include_multilingual: "true",
      q: `(lang:fr or lang:en) ${names} -is:digital -layout:art_series`,
    });
    let next: string | undefined = `https://api.scryfall.com/cards/search?${params}`;
    const data: unknown[] = [];
    for (let page = 0; next && page < pages; page += 1) {
      const answer = await request(next);
      data.push(...answer.data);
      next = answer.nextPage;
    }
    const cards = data.flatMap((raw) => {
      const valid = toCard(raw);
      if (!valid) return [];
      const { card, fullNames } = valid;
      // « Recto // Verso » : le nom du recto suffit, et le nom imprimé passe avant l'anglais.
      const names = fullNames
        .filter(Boolean)
        .reverse()
        .map((each) => each.split(" // ")[0] ?? each);
      return [{ card, name: names[0] ?? card.name, names }];
    });
    return rankByName(typed, cards).slice(0, MOST);
  };
  const words = nameWords(typed);
  if (words.length === 0) return [];
  const found = await ask(words.map((word) => `name:${word}`).join(" "));
  if (found.length > 0 || !isDeep) return found;
  const nearest = await nearestName(typed, options);
  if (nearest) return ask(`!"${nearest.replaceAll('"', "")}"`);
  // Une faute vers la fin d'un mot : son début suffit, à côté des autres mots entiers.
  if (words.length > 1) {
    const begun = [...words.keys()].map((at) =>
      words.map((word, index) => `name:${index === at ? word.slice(0, 3) : word}`).join(" "),
    );
    const close = await ask(`(${begun.map((each) => `(${each})`).join(" or ")})`);
    if (close.length > 0) return close;
  }
  // Une faute dans un mot : les autres suffisent souvent, et le nom le plus proche passe devant.
  for (const word of words.toSorted((one, other) => other.length - one.length).slice(0, 3)) {
    if (word.length < 3) break;
    const close = await ask(`name:${word}`, MOST_PAGES);
    if (close.length > 0) return close;
  }
  return [];
}
