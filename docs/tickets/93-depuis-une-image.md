# 93 — Partir de l'image d'une carte

Demande du 1er janvier 2027 : reprendre une carte à partir de son image, et retrouver son édition.

## Exigences

- E1 : l'image d'une carte donne sa version refaite : même édition, même cadre, même illustration.
- E2 : si le nom n'est pas reconnu, la page le demande, puis se sert quand même de l'image.
- E3 : une barre montre la part des tirages déjà comparés.

## Décisions

- Le nom du fichier sert d'abord. L'image reste dans le navigateur : seules les petites images des tirages se téléchargent.
- Chaque image se réduit à 16 × 22 points, sans sa clarté ni son contraste : un scan plus clair reste reconnu.
- Une photo prise de travail est remise à plat avant d'être comparée. Si la ressemblance est faible, la page le dit.
- Un nom français sur des règles en anglais ne compte plus comme un texte français.

## Ajout : le nom lu sur l'image

- E4 : si le nom du fichier ne désigne aucune carte, ou une carte qui ne ressemble pas à l'image, le nom se lit sur l'image.
- Le lecteur (Tesseract) se charge seulement à ce moment-là, depuis notre site. L'image ne quitte pas le navigateur.
