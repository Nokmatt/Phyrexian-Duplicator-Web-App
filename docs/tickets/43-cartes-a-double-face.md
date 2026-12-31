# 43. Cartes à double face

## Objectif

Choisir quelles faces s'impriment, et prendre chaque face dans l'édition voulue.

## Exigences

- E1: Dans la fenêtre des visuels, une carte à deux faces propose « Face 1 », « Face 2 » et « Les deux » pour la grande image de gauche.
- E2: La personne choisit d'imprimer les deux faces, seulement la face 1 ou seulement la face 2. Ce choix vaut pour toute la carte, tous exemplaires compris.
- E3: La grille montre les faces qui s'impriment. Les comptes de faces et de feuilles A4, « Mes decks » et le PDF suivent ce choix.
- E4: Quand une seule face est affichée, un clic sur un visuel ne change que cette face. Quand les deux sont affichées, il change les deux.
- E5: Chaque face peut donc venir d'une autre édition, d'une autre langue ou d'une autre source. La vignette dit l'édition de chaque face quand elles diffèrent.
- E6: Cela fonctionne pour un exemplaire ou pour tous, et avec les tirages au hasard.
- E7: Le choix est gardé après un rechargement, dans « Mes decks », dans un fichier exporté, et quand la liste change.
- E8: Un deck enregistré avant ce ticket s'ouvre sans changement et imprime les deux faces.
- E9: Une carte à une seule face ne montre rien de tout cela.
- E10: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Critères d'acceptation

Chaque exigence E a un test nommé.
