# 36. Avertir d'une image de basse définition

## Objectif

Avant d'imprimer, la personne sait quelles cartes ont une image de basse définition, et peut en changer en un clic.

## Exigences

- E1: Une carte garde l'information « basse définition » donnée par Scryfall. Un ancien deck sans cette information ne montre rien.
- E2: La vignette porte une marque discrète « Basse définition » dans la ligne d'édition, avec un nom vocal.
- E3: Au-dessus des cartes, une phrase donne le nombre de cartes concernées et un bouton « Les voir » qui ne montre qu'elles. Un second clic les remontre toutes.
- E4: La phrase ne compte que ce qui s'imprime. Elle disparaît quand il n'y en a plus.
- E5: L'impression n'est jamais bloquée pour cette raison.
- E6: Choisir une meilleure édition dans la galerie met la phrase à jour tout de suite.
- E7: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À modifier : `src/domain/card.ts`, `src/adapters/scryfall.ts`, `src/adapters/project-store.ts`, `src/ui/DuplicatorPage.tsx`, `src/ui/CardTile.tsx`, leur feuille de style, `src/i18n/fr.ts`, `src/i18n/en.ts`, `tests/scryfall.test.ts`, `tests/project-store.test.ts`, `e2e/tiles.spec.ts`.
Ne pas toucher : le PDF, `src/domain/sheet.ts`.

## Décisions déjà prises

- `Card` reçoit `lowRes?: true | undefined`, présent seulement quand `image_status` vaut `lowres`.
- Avec plusieurs visuels sur une ligne, la carte est concernée si un exemplaire imprimé l'est.
- Le filtre n'est pas enregistré.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : une carte sur deux en basse définition, phrase, filtre, retour.
2. Limite : ancien deck, carte à 0, réserve non imprimée.
3. Écran : 320 et 1 440 px, rangée toujours alignée, axe dans les deux thèmes.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
