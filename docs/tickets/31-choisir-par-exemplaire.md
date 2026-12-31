# 31. Choisir le visuel de chaque exemplaire

## Objectif

Dans la galerie, la personne choisit un visuel pour tous les exemplaires ou pour un seul.

## Exigences

- E1: Avec deux exemplaires ou plus, la galerie demande où appliquer : « Tous les exemplaires » (par défaut) ou « Exemplaire 1 », « Exemplaire 2 », et ainsi de suite.
- E2: Changer d'exemplaire montre son visuel actuel en grand et le sélectionne dans la liste.
- E3: « Appliquer » sur un exemplaire ne change que lui, et la fenêtre reste ouverte sur l'exemplaire suivant. Au dernier, elle se ferme.
- E4: Avec un seul exemplaire, rien de tout cela n'apparaît.
- E5: La vignette du deck montre le visuel du premier exemplaire et dit « 2 visuels » dans la ligne d'édition quand il y en a plusieurs.
- E6: Au-delà de 12 exemplaires, le choix de l'exemplaire est une liste déroulante. Jusqu'à 12, ce sont des boutons.
- E7: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Changement demandé après essai, le 31 décembre

Il remplace E1, E3 et E6 :

- À gauche de la grande carte, une colonne défilante montre une vignette par exemplaire, avec son numéro et sa pastille DPI. « Tous » est en haut.
- Le visuel choisi se voit tout de suite sur la vignette. Un clic l'enregistre aussitôt : il n'y a plus de bouton « Appliquer », et fermer la fenêtre ne perd rien. « Revenir au visuel d'avant » défait les choix faits dans la fenêtre.
- « Appliquer à tous » donne à toute la carte le visuel de l'exemplaire visé.
- « Au hasard » tire un visuel pour l'exemplaire visé, « Tous au hasard » un visuel par exemplaire, parmi ceux que les filtres laissent, sans doublon tant qu'il en reste assez.
- Avec un seul exemplaire : ni colonne, ni bouton pour tous.

## Fichiers

À modifier : `src/ui/PrintingGallery.tsx` et sa feuille de style, `src/ui/CardTile.tsx`, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/gallery.spec.ts`.
Ne pas toucher : `src/domain`, `src/adapters`, le PDF, la bibliothèque.

## Décisions déjà prises

- Utiliser `cardOfCopy` et `chooseCopyCard` du ticket 30.
- Boutons : groupe radio au-dessus des vignettes, sur une ligne qui passe à la suivante.
- Ctrl + Entrée suit la même règle que « Appliquer », puis passe à la carte suivante après le dernier exemplaire.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : 3 exemplaires, un visuel différent pour le 2, vérifié après rechargement.
2. Limite : 1 exemplaire, 13 exemplaires, « Tous » après des choix particuliers.
3. Clavier et tailles : 320, 390, 768 et 1 440 px, axe dans les deux thèmes.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
