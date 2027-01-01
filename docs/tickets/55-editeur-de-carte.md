# 55. Incubator : premier éditeur de carte

## Objectif

Dessiner une carte entière dans le site, la reprendre plus tard, et l'imprimer avec le deck.

## Exigences

- E1: Nom, coût de mana, type, illustration, texte de règles, texte d'ambiance, force et endurance, artiste, couleur du cadre. Chaque réglage se voit aussitôt.
- E2: La carte enregistrée fait 1500 × 2100 pixels (600 DPI). La même description dessine l'aperçu et l'image finale.
- E3: Annuler et rétablir, vingt actions, boutons et Ctrl + Z, Ctrl + Y, Ctrl + Maj + Z. Un glissement compte pour une action. Dans un champ de texte, le raccourci reste celui du navigateur. Le brouillon revient après un rechargement.
- E4: L'illustration se place au doigt, à la souris ou au clavier, et remplit toujours sa fenêtre. L'écran annonce sa vraie netteté, pas celle du rendu.
- E5: Un texte trop long rétrécit jusqu'à un corps lisible. Au-delà, l'écran le signale. Un symbole inconnu ou un coût illisible est signalé aussi.
- E6: Une carte gardée se reprend dans l'éditeur. L'enregistrer crée une autre version : un deck déjà prêt ne change pas.
- E7: Aucun débordement à 320 px, aucun défaut d'accessibilité.

## Décisions

- Les cadres sont les nôtres, dessinés par le code (`src/adapters/scene-painter.ts`). Rien ne vient d'une carte officielle, et la carte porte « Carte personnelle, non officielle ».
- Polices : Newsreader et Philosopher (ticket 73), licence libre OFL 1.1 (`public/fonts/OFL.txt`), chargée avec l'éditeur seulement.
- La scène (`src/domain/scene.ts`) ne contient aucun pixel. L'illustration d'origine est gardée telle quelle.

## Pas encore là

Calques, texte en relief, cartes à deux faces dessinées, loyauté et chapitres, gabarits par édition, reconnaissance d'une photo.
