# 29. Garder les éditions choisies quand la liste change

## Objectif

Ajouter une carte ou changer une quantité dans la liste, puis préparer à nouveau, ne fait plus perdre les éditions choisies.

## Exigences

- E1: À la nouvelle préparation, une ligne qui a le même nom, la même extension, le même numéro et la même section garde sa carte. Seules les lignes nouvelles sont cherchées.
- E2: La quantité écrite dans la liste gagne.
- E3: Une même carte écrite deux fois garde les deux choix, dans l'ordre des lignes.
- E4: Changer l'extension ou le numéro d'une ligne relance la recherche de cette ligne.
- E5: Les cartes gardées s'affichent tout de suite, pendant que les nouvelles se cherchent. En cas de panne, elles restent à l'écran.
- E6: Une carte absente la première fois est cherchée à nouveau.
- E7: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À modifier : `src/domain/project.ts`, `src/app/deck-store.ts`, `src/ui/DuplicatorPage.tsx` si l'attente l'exige, `tests/project-store.test.ts`, `e2e/project.spec.ts`.
Ne pas toucher : `src/adapters`, le PDF, la bibliothèque.

## Décisions déjà prises

Dans `src/domain/project.ts` :

```ts
/** La carte déjà connue pour chaque nouvelle ligne, ou `null` s'il faut la chercher. */
export function reuseCards(
  lines: DeckLine[],
  previous: ReadonlyArray<{ line: DeckLine; card: Card | null; fallback: boolean }>,
): ({ card: Card; fallback: boolean } | null)[];
```

- Noms comparés sans casse ni espaces autour. Chaque ancienne ligne sert une seule fois.
- Aucune ligne nouvelle : aucune requête.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : une ligne ajoutée, les autres gardées.
2. Limite : doublons, ordre des lignes changé, quantité changée.
3. Erreur : panne pendant la recherche des nouvelles lignes.
4. Écran, `e2e/project.spec.ts` : choisir une édition, ajouter une ligne, préparer, l'édition est encore là et une seule carte est demandée.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
