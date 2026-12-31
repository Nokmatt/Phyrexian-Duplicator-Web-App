# 42. Supprimer une carte, et compteur à 0

## Objectif

Retirer une carte de la préparation avec un bouton. À 0 exemplaire, la carte reste au contraire visible, sans s'imprimer.

## Exigences

- E1: Chaque carte de la grille a un bouton « Supprimer », et la fenêtre des visuels aussi. Son logo est une carte avec une croix rouge. Il est discret, mais offre au moins 40 px au toucher.
- E2: Une petite fenêtre demande de confirmer, avec le nom de la carte. « Annuler » a le focus. Échap annule, sans fermer la fenêtre des visuels.
- E3: Confirmer retire la carte entière, tous exemplaires compris, de la grille, des filtres, du compte, du PDF et de l'enregistrement. Depuis la fenêtre des visuels, la fenêtre se ferme.
- E4: La ligne correspondante quitte aussi la liste. Préparer à nouveau ne fait pas revenir la carte, et les autres cartes gardent leur visuel et leur quantité.
- E5: Si la liste a été modifiée sans être préparée, seule une ligne identique à celle de la carte est retirée du texte. Le reste du texte ne change pas.
- E6: Le compteur descend jusqu'à 0, jamais en dessous. À 0, le bouton « − » est inactif.
- E7: À 0, la carte garde sa place et son visuel dans la grille, estompée, avec la mention « Non imprimée ». « + » la remet à 1. Elle ne compte ni dans les cartes, ni dans les faces, ni dans les feuilles, ni dans le PDF.
- E8: La liste « retirées » du bas de page disparaît : la grille la remplace.
- E9: Après une suppression, le focus va à la carte suivante, sinon à la précédente, sinon au champ.
- E10: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli, sauf ceux de la liste « retirées », réécrits pour E7.

## Fichiers

À créer : `src/domain/remove-line.ts`, `tests/remove-line.test.ts`, `e2e/remove.spec.ts`.
À modifier : `src/app/deck-store.ts`, `src/ui/CardTile.tsx`, `src/ui/DuplicatorPage.tsx`, `src/ui/PrintingGallery.tsx`, leurs feuilles de style, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/quantity.spec.ts`.

## Décisions déjà prises

- Le numéro de ligne sert d'identifiant. Retirer une ligne décale les suivantes : `entries`, `problems` et `settledLines` sont renumérotés ensemble. Ne pas laisser de ligne vide à la place, car une ligne vide peut changer de section.
- `removeLine(text, line)` est une fonction pure, sans `store`.
- La question réutilise `Confirm`.
- La recherche en cours des éditions ne doit pas remettre une carte supprimée.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : supprimer au milieu, puis préparer à nouveau ; passer à 0 puis à 1.
2. Limite : première, dernière et seule carte ; même carte sur deux lignes ; ligne vide qui sépare la réserve.
3. Erreur : annuler, liste modifiée sans être préparée, suppression pendant la recherche des éditions.
4. Écran : clavier, 320 px, rechargement de la page.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
