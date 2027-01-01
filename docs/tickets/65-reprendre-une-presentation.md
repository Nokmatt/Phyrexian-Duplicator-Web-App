# 65. Incubator : reprendre la présentation d'une autre carte

## Exigences

- E1: Dès qu'une carte dessinée est gardée, l'éditeur propose « Présentation d'une autre de tes cartes ». La choisir reprend son cadre, sa couleur, sa couronne, l'opacité de ses fonds et ses calques.
- E2: Les textes, le coût, le type et l'illustration de la carte en cours restent. « Annuler » rend la présentation d'avant.

## Décisions

- Les calques repris remplacent ceux de la carte : deux essais de suite ne s'empilent pas.
- C'est une copie : modifier le modèle ensuite ne change pas les cartes déjà faites.
