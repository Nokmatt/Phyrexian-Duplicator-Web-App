# 90 — Un calque pour chaque partie de la carte

Demande du 1er janvier 2027 : choisir, déplacer, modifier, retirer et rajouter chaque partie de la
carte, avec les réglages à gauche, la carte en grand au milieu et les calques à droite.

## Exigences

- E1 : un clic sur la carte montre l'élément choisi ; un glissement le déplace ; un double clic mène à son contenu.
- E2 : chaque élément a sa couleur, son opacité, sa taille, sa place et son angle ; il se masque, se verrouille, se retire et se rajoute.
- E3 : la liste des calques est aussi haute que la carte, défile au-delà, et se range par glisser-déposer ou avec « Vers l'avant » et « Vers l'arrière ».
- E4 : une pastille brillante, à notre logo, accompagne les rares et les mythiques ; elle se pose ou s'enlève sur toute carte.

## Décisions

- `domain/parts.ts` décrit les éléments. Seul ce qui change s'écrit : une ancienne carte s'ouvre telle quelle.
- Chaque élément se dessine sur sa feuille, gardée pour l'aperçu ; sa place n'oblige pas à le redessiner.
- Au doigt, on choisit avant de déplacer : faire défiler la page ne dérange pas la carte.
- La mention « Carte personnelle, non officielle » n'est pas un calque : rien ne la cache.
