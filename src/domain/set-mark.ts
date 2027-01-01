import { partStyle } from "./parts.ts";
import type { Rarity, Scene } from "./scene.ts";

/** Notre enclume, choisie exprès à la place du symbole d'une extension. */
export const ANVIL = "foundry";
/** Ces éditions de base sont sorties sans aucun symbole. */
const WITHOUT = new Set("lea leb 2ed 3ed 4ed 5ed ced cei fbb 4bb sum rqs".split(" "));
/** Avant Exodus, le symbole restait noir quelle que soit la rareté. */
const ALWAYS_BLACK = new Set(
  "arn atq leg drk fem ice hml all mir vis wth tmp sth chr ren rin por po2 itp".split(" "),
);

export const hasMark = (set: string | null): boolean => !set || !WITHOUT.has(set.toLowerCase());
/** L'extension dont la carte porte le symbole. `null` : notre enclume. */
export function markOf(scene: Pick<Scene, "parts" | "set">): string | null {
  const own = partStyle(scene, "symbol").set;
  return own === ANVIL ? null : (own ?? scene.set);
}
export const markRarity = (set: string, rarity: Rarity): Rarity =>
  ALWAYS_BLACK.has(set) ? "common" : rarity;
