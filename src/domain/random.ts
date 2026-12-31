/**
 * Tire `count` éléments au hasard, sans doublon tant qu'il en reste assez.
 * `avoid` : ceux à ne reprendre que s'il n'y a rien d'autre.
 */
export function drawRandom<T>(
  items: readonly T[],
  count: number,
  { avoid = () => false, random = Math.random }: DrawOptions<T> = {},
): T[] {
  if (items.length === 0) return [];
  const shuffle = (list: T[]) => {
    for (let last = list.length - 1; last > 0; last -= 1) {
      const other = Math.floor(random() * (last + 1));
      [list[last], list[other]] = [list[other] as T, list[last] as T];
    }
    return list;
  };
  const fresh = shuffle(items.filter((item) => !avoid(item)));
  const drawn = [...fresh, ...shuffle(items.filter(avoid))].slice(0, count);
  while (drawn.length < count) drawn.push(...shuffle([...items]).slice(0, count - drawn.length));
  return drawn;
}

type DrawOptions<T> = { avoid?: (item: T) => boolean; random?: () => number };
