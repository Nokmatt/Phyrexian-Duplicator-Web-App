# 70. Incubator : trouver la carte sur une photo ordinaire

Le ticket 64 supposait une table unie. Sur 72 photos simulées (bois clair et sombre, tissu noir, nappe, tapis de jeu, bureau encombré ; ombre, reflet, lumière inégale), il se trompait presque partout.

## Exigences

- E1: Les coins proposés résistent à une table veinée, à une lumière inégale, à une ombre portée et à un autre objet posé à côté.
- E2: Quand rien ne ressemble à une carte, les poignées restent à leur place de départ.

## Décisions

- La carte est la plus grande tache qui se détache du fond ; ses bords se lisent ensuite comme des lignes entières, là où la couleur change d'un coup.
- Mesure : 95 % des photos simulées à moins de 6 % du vrai coin, 60 % à moins de 3 %. Une carte à bord noir sur un tissu noir reste à ajuster à la main.
- Ce n'est qu'une proposition : la personne garde les poignées.
