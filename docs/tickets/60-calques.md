# 60. Incubator : calques de texte et d'image

## Exigences

- E1: « Ajouter un texte » et « Poser une image » ajoutent un calque au-dessus de la carte, douze au plus par face. Le rendu final et le PDF dessinent la même chose que l'aperçu.
- E2: Chaque calque a son contenu, sa couleur (palette, HEX ou RVB), son contour, son opacité au pour cent près, sa taille, sa position et son angle. Tout s'annule, et le brouillon garde tout.
- E3: Un calque passe devant ou derrière, se masque, se verrouille, se duplique, se retire, et revient à ses réglages de départ. Le calque ouvert se déplace à la souris ou au doigt ; sinon, c'est l'illustration qui bouge.
- E4: Aucun débordement à 320 px, aucun défaut d'accessibilité.

## Décisions

- Une image posée voyage dans la description de la carte (1500 pixels de côté au plus, 6 Mo) : fichier exporté, brouillon et reprise n'ont rien d'autre à transporter.
- La mention « Carte personnelle, non officielle » reste au-dessus des calques.
- Le stockage des cartes à soi se charge seulement quand il sert : le premier écran perd 1 ko.

## Pas encore là

Groupes, masques, et calques sur le cadre, le titre ou le texte de règles.
