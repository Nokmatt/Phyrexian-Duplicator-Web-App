# 48. Affichage du deck en images ou en lignes

## Objectif

Voir plus de cartes à la fois, ou les voir en plus grand (DUP-08).

## Exigences

- E1: Près de l'ordre des cartes, un menu « Affichage » propose : Grandes images, Images, Petites images, Lignes. « Images » est l'affichage de départ et ne change pas.
- E2: Le nombre de colonnes suit la largeur de l'écran dans chaque affichage. Rien ne déborde à 320 px.
- E3: En lignes, une carte montre sa vignette, son nom, son coût, son édition, son DPI, son compteur et son bouton « Supprimer ». Une carte à deux faces montre les deux vignettes.
- E4: Le choix reste après un rechargement. Une valeur inconnue ou un navigateur sans mémoire donne « Images ».
- E5: Toutes les actions d'une carte marchent dans chaque affichage, au clavier aussi.
- E6: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Critères d'acceptation

Chaque exigence E a un test nommé.
