# 30. Un visuel par exemplaire : règles, enregistrement et PDF

## Objectif

Quatre exemplaires d'une même carte peuvent avoir quatre visuels différents. Aucun écran nouveau dans ce ticket.

## Exigences

- E1: Chaque exemplaire d'une ligne a son visuel. Sans choix particulier, c'est celui de la ligne (`card`).
- E2: Réduire la quantité retire les derniers exemplaires. L'augmenter ajoute des exemplaires avec le visuel de la ligne. Passer à 0 puis réintégrer la carte garde les choix.
- E3: Choisir un visuel pour tous les exemplaires (`chooseCard`) efface les choix particuliers.
- E4: Le PDF, l'aperçu et le nombre de feuilles suivent le visuel de chaque exemplaire, dans l'ordre.
- E5: Les choix sont enregistrés, exportés et importés. Un deck enregistré avant ce ticket s'ouvre comme avant.
- E6: Deux decks qui n'ont pas les mêmes choix sont différents pour `isSameDeck`.
- E7: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `src/domain/copies.ts`, `tests/copies.test.ts`.
À modifier : `src/domain/project.ts`, `src/adapters/project-store.ts`, `src/app/deck-store.ts`, `src/ui/DuplicatorPage.tsx` (seulement les entrées données à `ExportPanel`), `tests/project-store.test.ts`.
Ne pas toucher : `src/workers`, `src/domain/sheet.ts`, la galerie, `src/adapters/scryfall.ts`.

## Décisions déjà prises

Dans `src/domain/copies.ts` :

```ts
import type { Card } from "./card.ts";
export type CopyChoices = {
  card: Card | null;
  /** Autres visuels utilisés par cette ligne, chacun une seule fois. */
  alternates?: Card[] | undefined;
  /** Par exemplaire : 0 pour `card`, n pour `alternates[n - 1]`. Un exemplaire absent vaut 0. */
  copyChoices?: number[] | undefined;
};
export function cardOfCopy(entry: CopyChoices, copy: number): Card | null;
/** `copy` commence à 0. Rend le même objet si rien ne change. */
export function chooseCopyCard<E extends CopyChoices>(entry: E, copy: number, card: Card): E;
/** Oublie les choix au-delà de `quantity`. Avec 0, garde tout. */
export function resizeCopies<E extends CopyChoices>(entry: E, quantity: number): E;
/** Exemplaires voisins de même visuel regroupés, pour le PDF. */
export function printRuns(entry: CopyChoices, quantity: number): { quantity: number; card: Card }[];
```

- Deux visuels sont les mêmes si leur `id` est le même.
- Un visuel qui ne sert plus sort de `alternates`, et les numéros sont corrigés. Sans aucun choix particulier, les deux champs sont absents.
- `SavedEntry` et `DeckEntry` reçoivent les deux champs optionnels. `cleanEntries` et `snapshotFromState` les gardent.
- Validation : `alternates` au plus 500 cartes, `copyChoices` au plus 500 entiers de 0 à `alternates.length`. Un numéro hors limite rend le deck illisible, comme les autres erreurs.
- Nouvelle action du deck : `chooseCopyCard: (line: number, copy: number, card: Card) => void`, enregistrée comme `setQuantity`.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal, `tests/copies.test.ts` : 4 exemplaires, 2 visuels, `printRuns` rend le bon ordre.
2. Limite : réduire puis augmenter, passer à 0 puis revenir, visuel inutilisé retiré, exemplaire remis au visuel de la ligne.
3. Erreur, `tests/project-store.test.ts` : numéro hors limite refusé, ancien deck accepté, export puis import identiques.
4. Écran, `e2e/export.spec.ts` : un deck enregistré avec deux visuels donne un PDF qui demande les deux images.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
