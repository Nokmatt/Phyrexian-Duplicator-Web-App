# 26. Changer l'édition d'une carte du deck

## Objectif

Le deck sait remplacer l'édition d'une carte, et chaque vignette dit quelle édition sera imprimée.

## Exigences

- E1: `chooseCard` remplace la carte d'une ligne sans changer la quantité, la section ni la liste écrite. La mention « édition de remplacement » disparaît pour cette ligne : la personne a choisi.
- E2: L'action `chooseCard` du deck enregistre le changement comme les autres. Choisir la carte déjà en place n'écrit rien.
- E3: Sous le compteur de chaque vignette, une ligne discrète donne l'extension, le numéro et la langue, comme « CMM 396 · FR ». Sa place est réservée : le message d'erreur de quantité la remplace sans rien décaler.
- E4: Dans une rangée, bandeaux, images et compteurs restent alignés à 1 px près. Une carte double face a une seule ligne d'édition.
- E5: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À modifier : `src/domain/project.ts`, `src/app/deck-store.ts`, `src/ui/CardTile.tsx`, `src/ui/DuplicatorPage.module.css`, `tests/project-store.test.ts`, `e2e/tiles.spec.ts`.
Ne pas toucher : la recherche des cartes, le PDF, la bibliothèque.

## Décisions déjà prises

Dans `src/domain/project.ts` :

```ts
/** Rend la même liste, le même objet, si rien ne change. */
export function chooseCard<E extends { line: { line: number }; card: Card | null; fallback: boolean }>(
  entries: E[],
  line: number,
  card: Card,
): E[];
```

Dans `src/app/deck-store.ts` : `chooseCard: (line: number, card: Card) => void`, sur le modèle de `setQuantity`.

- Texte de la ligne : `card.set` en majuscules, `card.number`, « · », `card.lang` en majuscules. Pas de nouvelle clé de traduction.
- Style : `var(--text-muted)`, petite taille déjà utilisée dans la feuille, chiffres alignés, une seule ligne, coupée par « … » si elle est trop longue.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal, `tests/project-store.test.ts` : « plan 1 : chooseCard change la carte et garde la quantité et la section ».
2. Limite, même fichier : « plan 2 : la même carte ou une ligne inconnue rend la même liste ».
3. Écran, `e2e/tiles.spec.ts` : « chaque vignette donne son édition, sans décaler la rangée », à 320 et 1 440 px, avec une double face et une quantité invalide.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
