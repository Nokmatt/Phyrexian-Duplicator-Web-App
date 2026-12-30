# 05. Calculer les pages à imprimer

## Objectif

Savoir exactement où va chaque carte sur les feuilles A4.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Écart maximal de 0,001 point sur les positions testées.
- E3: Aucun trait ne touche une carte, avec les deux profils.
- E4: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/domain/sheet.ts`, `tests/layout.test.ts`.
Ne pas toucher : La taille des cartes : 180 × 252 points, soit 63,5 × 88,9 mm.

## Décisions déjà prises

Compléter `src/domain/sheet.ts` et écrire les nouveaux tests dans `tests/layout.test.ts`. `cardPosition` existe déjà ; ne pas changer ses valeurs.

```ts
export type PrintProfile = "historique" | "massicot";
export const GAP_MM: Record<PrintProfile, number> = { historique: 0.508, massicot: 0 };
export type Surface = { imageUrl: string };
export type Placement = Surface & { x: number; y: number };
/** Une surface par face et par exemplaire, dans l'ordre de la liste. */
export function listSurfaces(
  entries: { quantity: number; faces: { originalUrl: string }[] }[],
): Surface[];
/** Découpe les surfaces en pages de 9, dans l'ordre. */
export function layoutPages(surfaces: Surface[], profile: PrintProfile): Placement[][];
export type Segment = { x1: number; y1: number; x2: number; y2: number };
/** Traits de coupe, uniquement dans les marges, jamais sur une carte. */
export function cutMarks(profile: PrintProfile): Segment[];
```
Pour `cutMarks` : chaque bord vertical et horizontal de carte est prolongé dans la marge. Le trait commence à 3 mm du bord de la feuille et s'arrête à 1 mm de la grille. Avec le profil massicot, deux bords au même endroit donnent un seul trait.

Ordre de travail, une petite fonction à la fois, `pnpm typecheck` après chacune :

1. `GAP_MM` et les types.
2. `listSurfaces` : deux boucles (exemplaires, puis faces).
3. `layoutPages` : `cardPosition(index % CARDS_PER_PAGE, GAP_MM[profile])` ; nouvelle page tous les 9.
4. `cutMarks` : fonction privée `edges(size, card, gap)` qui rend les bords arrondis à 6 décimales, sans doublon (`new Set`). Puis deux traits par bord vertical (haut et bas) et deux par bord horizontal (gauche et droite). 3 mm = `3 * POINTS_PER_MM`.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : 4 exemplaires d'une carte à 1 face → 4 surfaces, 1 page.
2. Limite : 0, 9 et 10 surfaces → 0, 1 et 2 pages.
3. Deux faces : 2 exemplaires → 4 surfaces dans l'ordre face 1, face 2, face 1, face 2.
4. Traits : 12 positions uniques × 2 côtés = 24 en historique ; 8 × 2 = 16 en massicot.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
