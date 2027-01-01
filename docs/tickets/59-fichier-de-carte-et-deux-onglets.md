# 59. Incubator : exporter une carte, deux onglets, texte lisible

## Exigences

- E1: « Exporter » enregistre la carte ouverte dans un fichier, avec son texte, ses réglages et ses illustrations. « Ouvrir un fichier » la rouvre ici ou sur un autre appareil, sans doublon. Un autre fichier est refusé avec une phrase claire.
- E2: Deux onglets qui modifient le même brouillon : l'écran demande quelle version garder. « Annuler » rend l'autre choix. Si le navigateur ne peut plus garder le brouillon, l'écran le dit et propose l'export.
- E3: Un texte trop proche de la clarté de son fond est signalé (rapport inférieur à 3).

## Décisions

- Le fichier d'une carte est la ligne déjà écrite dans un deck exporté : un seul format à relire et à contrôler.
