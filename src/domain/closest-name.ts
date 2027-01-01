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
