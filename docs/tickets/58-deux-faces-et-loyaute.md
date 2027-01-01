# 58. Incubator : dessiner une carte à deux faces, et un planeswalker

## Exigences

- E1: « Ajouter un verso » ouvre une seconde face, avec son nom, son texte, son illustration et sa couleur. Recto et verso se modifient tour à tour.
- E2: Annuler, rétablir et le brouillon couvrent les deux faces. Dans le deck, les deux images font 1500 × 2100 pixels, et chaque face montre son nom et son coût.
- E3: Une carte à deux faces gardée se reprend entière, et voyage entière dans un deck exporté.
- E4: Le champ « Force et endurance » devient « Loyauté » pour un planeswalker et « Défense » pour une bataille. Une ligne qui commence par « +1 : », « 0 : » ou « -2 : » porte un écusson, dessiné par nous.

## Décisions

- Une carte du deck se refait toujours face par face (ticket 56) : l'autre face garde son visuel.
- Chapitres de saga et capacités à niveaux : pas encore là.
