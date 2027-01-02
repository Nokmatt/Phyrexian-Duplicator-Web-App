const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .toLowerCase()
    .trim();

/** Le nombre de lettres à changer pour passer d'un mot à l'autre. Au-delà de `limit`, le compte s'arrête. */
function changes(one: string, other: string, limit: number): number {
  let row = Array.from({ length: other.length + 1 }, (_, index) => index);
  for (let at = 1; at <= one.length; at += 1) {
    const next = [at];
    for (let to = 1; to <= other.length; to += 1)
      next.push(
        Math.min(
          (row[to] ?? 0) + 1,
          (next[to - 1] ?? 0) + 1,
          (row[to - 1] ?? 0) + (one[at - 1] === other[to - 1] ? 0 : 1),
        ),
      );
    if (Math.min(...next) > limit) return limit + 1;
    row = next;
  }
  return row[other.length] ?? 0;
}

/** Plus d'une lettre fausse sur trois : ce n'est plus le même nom. */
const MOST = 0.34;

/** Les noms de cartes les plus proches d'un nom lu de travers, le plus proche d'abord. */
export function closestNames(read: string, names: readonly string[], count: number): string[] {
  const wanted = plain(read);
  if (wanted.length < 5) return [];
  const limit = Math.floor(wanted.length * MOST);
  return names
    .flatMap((name) => {
      // Une carte double ne montre que le nom de son recto.
      const own = plain(name.split(" // ")[0] ?? name);
      if (Math.abs(own.length - wanted.length) > limit) return [];
      const away = changes(wanted, own, limit);
      return away > limit ? [] : [{ name, away }];
    })
    .toSorted((one, other) => one.away - other.away)
    .slice(0, count)
    .map(({ name }) => name);
}

const bare = (text: string) => plain(text).replaceAll(" ", "");
/** Deux écritures du même nom : « lance rage », « Lance-Rage » et « lancerage ». */
export const isSameName = (one: string, other: string) =>
  bare(one) !== "" && bare(one) === bare(other);

const spaced = (text: string) =>
  nameWords(plain(text.replace(/[^\p{L}\p{M}\p{N}]+/gu, " "))).join(" ");

/** Les mots d'un nom écrit à la main, sans tirets ni ponctuation. */
export const nameWords = (text: string): string[] => text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Du plus proche au plus lointain : le même nom, puis ceux qui commencent ainsi, puis les autres. */
export function rankByName<T extends { names: readonly string[] }>(
  typed: string,
  cards: readonly T[],
): T[] {
  const wanted = bare(typed);
  const start = spaced(typed);
  const rank = (name: string) => {
    const own = bare(name);
    if (own === wanted) return 0;
    if (spaced(name).startsWith(start)) return 1;
    if (own.startsWith(wanted)) return 2;
    return own.includes(wanted) ? 3 : 4 + changes(wanted, own, wanted.length) / 100;
  };
  const best = ({ names }: T) => Math.min(...names.map(rank));
  return cards.toSorted((one, other) => best(one) - best(other));
}
