# 54. Incubator : ajouter une carte à soi

## Objectif

Une personne ajoute au deck une carte qui n'existe sur aucun site, depuis ses propres images.

## Exigences

- E1: Dans Incubator : image, nom, type, quantité. « Ajouter au deck » l'ajoute au deck principal, sans rien demander au réseau.
- E2: La carte suit les mêmes règles que les autres : quantité, filtres par type, netteté, Vault, PDF. Elle revient après un rechargement.
- E3: Deux faces au choix. Un champ oublié, un nom impossible à écrire dans une liste ou un fichier illisible : une phrase dit quoi faire, rien n'est perdu.
- E4: « Tes cartes » les garde toutes : ajouter plus tard, ou supprimer après confirmation. Un PDF dont l'image a été supprimée s'arrête et nomme la carte.
- E5: Un deck exporté emporte ses cartes à soi. À l'import, une carte déjà présente n'est jamais remplacée.
- E6: Aucun débordement à 320 px, aucun défaut d'accessibilité.

## Décisions

- Dans la liste : `1 Ma carte (PERSO) <identifiant>`. L'image a pour adresse `perso:<identifiant>/<face>`.
- Les images restent dans ce navigateur (`phyrexian-foundry-creations`), à part des decks. « Réinitialiser » dans Duplicator ne les efface pas.
- L'image est centrée et coupée au format d'une carte, 1500 pixels de large au plus (600 DPI). PNG reste en PNG, le reste en JPEG.
