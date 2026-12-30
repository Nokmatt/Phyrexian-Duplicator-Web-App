# 11. Corriger les traits de coupe

## Objectif

Le PDF imprimé se coupe comme prévu : traits aux mesures demandées, Massicot proposé en premier.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Aucun trait ne touche une carte, page pleine ou partielle.
- E3: Les tests changés sont seulement ceux qui vérifiaient les anciennes valeurs.
- E4: `pnpm check` réussit.

## Fichiers

À créer ou modifier : `src/domain/sheet.ts`, `src/workers/`, `src/adapters/pdf-client.ts`, `src/ui/ExportPanel.tsx`, `tests/layout.test.ts`, `tests/build-pdf.test.ts`, `e2e/export.spec.ts`.
Ne pas toucher : la position et la taille des cartes, déjà justes.

## Décisions déjà prises

- Massicot, choisi par défaut : trait noir de 0,15 mm, à 1,25 mm de la carte et 1,50 mm du bord de la feuille. 8 traits de 12,40 mm et 8 de 7,00 mm, même si la page est partielle.
- Historique : trait gris 0,25 de 0,35 point, de 1 à 5 points de la carte, autour des cartes présentes, comme l'application de bureau.
- Le PDF demande une impression à 100 % au lecteur de PDF.
- Les réglages modifiables et la calibration de 50 mm viendront dans un autre ticket.

## Plan de test

1. Normal : longueurs, épaisseur et gris des deux profils.
2. Limite : pages de 1 et 4 cartes.
3. Écran : Massicot coché à l'ouverture, Historique accessible au clavier.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
