# 62. Incubator : partir d'une carte existante

## Exigences

- E1: « Partir d'une carte existante » cherche une carte par son nom français ou anglais, sans passer par un deck. Son texte français, ses réglages et son illustration remplissent l'éditeur ; « Annuler » rend la carte d'avant.
- E2: Une carte à double face arrive avec son recto et son verso. Un nom inconnu ou une panne s'explique en une phrase.
- E3: Pendant la création d'un PDF, les pixels bruts de chaque image se libèrent aussitôt : 250 cartes tiennent sous 900 Mo, et la barre avance jusqu'au bout sans longue attente à la fin.

Ajout du 1er janvier : quand aucune carte ne porte le nom demandé, un jeton du même nom est repris (« Treasure »).
