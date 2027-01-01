# 61. Créer une carte introuvable, couleur du cadre et couronne

## Exigences

- E1: Une carte introuvable propose « Créer dans Incubator ». Incubator s'ouvre avec son nom, et « Mettre dans le deck » écrit la carte à la place de la ligne, avec sa quantité. Les autres lignes ne bougent pas.
- E2: La même chose marche avec une image toute faite, recto et verso.
- E3: « Ma couleur » donne au cadre une couleur libre, en palette, HEX ou RVB. « Couronne de légende » pose une couronne dessinée par nous ; « Refaire » la pose d'elle-même sur une carte légendaire.

## Décisions

- Les trois tons du cadre sont tirés de la couleur choisie : éclaircie, foncée, puis presque blanche sous le texte, pour qu'il reste lisible.
- Les cartes gardées avant ce ticket se rouvrent sans couronne.
