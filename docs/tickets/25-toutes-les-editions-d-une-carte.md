# 25. Trouver toutes les éditions d'une carte

## Objectif

Une fonction rend tous les visuels imprimés d'une carte, en français et en anglais. Aucun écran dans ce ticket.

## Exigences

- E1: `listPrintings` rend toutes les éditions françaises et anglaises d'une carte, page après page, sans en limiter le nombre.
- E2: Chaque page reçue est rendue tout de suite par `onPage`, avec la liste complète à ce moment. L'ordre déjà rendu ne change jamais : les nouvelles éditions s'ajoutent à la fin.
- E3: Dans une page, le français passe d'abord, puis la date la plus récente.
- E4: Les tirages numériques, sans vraie image ou de type `art_series` sont exclus. Un même identifiant n'apparaît qu'une fois.
- E5: `Card` garde l'identifiant commun à toutes ses éditions, `oracleId`. Il est enregistré avec le deck. Un ancien deck sans `oracleId` s'ouvre toujours, et la recherche se fait alors par le nom exact.
- E6: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `src/domain/printing.ts`, `src/adapters/printings.ts`, `tests/printings.test.ts`.
À modifier : `src/domain/card.ts`, `src/adapters/scryfall.ts`, `src/adapters/project-store.ts`, `tests/project-store.test.ts`.
Ne pas toucher : `src/ui`, `src/app`, `src/workers`, `e2e`.

## Décisions déjà prises

`src/domain/card.ts` : ajouter `oracleId?: string | undefined` à `Card`.

`src/domain/printing.ts` :

```ts
import type { Card } from "./card.ts";
/** Un tirage imprimé d'une carte, avec ce qui aide à le choisir. */
export type Printing = {
  card: Card;
  source: "scryfall";
  setName: string;
  /** Date de sortie, comme « 2023-08-04 ». Vide si inconnue. */
  releasedAt: string;
  fullArt: boolean;
  foil: boolean;
  /** Faux : image de basse définition. */
  highRes: boolean;
};
/** Français d'abord, puis le plus récent. Rend une nouvelle liste. */
export function sortPrintings(printings: Printing[]): Printing[];
```

`src/adapters/printings.ts` :

```ts
export type PrintingOptions = LookupOptions & { onPage?: (printings: Printing[]) => void };
export async function listPrintings(card: Card, options?: PrintingOptions): Promise<Printing[]>;
```

- Dans `scryfall.ts`, exporter `createClient`, `toCard` et `exactName`, sans changer leur comportement. `toCard` remplit `card.oracleId`. Ajouter à `RawCard`, tous optionnels : `set_name` (texte), `layout` (texte), `full_art` (booléen), `finishes` (liste de textes). `toCard` rend en plus `setName`, `layout`, `fullArt`, `finishes`.
- Une seule recherche, sur `https://api.scryfall.com/cards/search`, avec les paramètres `unique=prints`, `order=released`, `dir=desc`, `include_multilingual=true`, `include_extras=true`, `include_variations=true` et `q`.
- `q` avec `oracleId` : `oracleid:<id> (lang:fr or lang:en) -is:digital -layout:art_series`. Sans `oracleId` : remplacer `oracleid:<id>` par `exactName(card.name)`.
- Suivre `nextPage` jusqu'à la fin. Les pauses entre requêtes sont déjà dans `createClient`.
- `foil` : `finishes` contient `foil` ou `etched`. `highRes` : `image_status` vaut `highres_scan`.
- `project-store.ts` : `oracleId: v.optional(v.string())` dans `CardSchema`.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

Dans `tests/printings.test.ts`, avec le faux réseau de `tests/scryfall.test.ts` (recopier `fakeScryfall`). Un test par ligne, avec ces noms :

1. « plan 1, normal : le français d'abord, puis le plus récent » : une page, 2 anglais et 2 français mélangés.
2. « plan 2, limite : deux pages s'ajoutent sans changer l'ordre déjà rendu » : `onPage` est appelé 2 fois, la deuxième liste commence par la première.
3. « plan 3, tri : numérique, sans image, art_series et doublon sont exclus ».
4. « plan 4, ancien deck : sans oracleId, la recherche se fait par le nom exact ».
5. « plan 5, erreur : une panne au milieu rejette, et la première page a déjà été rendue ».
6. « plan 6, annulation : un signal annulé arrête la recherche ».
7. Dans `tests/project-store.test.ts` : « oracleId est gardé, et un ancien deck sans oracleId s'ouvre ».

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
