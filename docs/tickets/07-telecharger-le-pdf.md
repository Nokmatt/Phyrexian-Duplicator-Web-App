# 07. Télécharger le PDF depuis l'écran

## Objectif

La personne choisit son réglage de coupe et télécharge un PDF prêt à imprimer.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Un double clic ne lance pas deux exports.
- E3: Après « Arrêter » ou une erreur, un nouvel export fonctionne.
- E4: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/ui/ExportPanel.tsx`, `src/ui/ExportPanel.module.css`, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `e2e/export.spec.ts`.
Ne pas toucher : Le moteur PDF et les calculs de page.

## Décisions déjà prises

- `src/ui/ExportPanel.tsx` et son fichier CSS, visibles quand des cartes sont prêtes.
- Choix du réglage : « Historique (0,508 mm entre les cartes) » par défaut, ou « Massicot (cartes collées) ».
- Résumé : nombre de cartes à imprimer, de faces et de feuilles.
- Bouton « Créer le PDF ». Pendant le travail : `<progress>`, « 12 images sur 60 » et bouton « Arrêter ».
- À la fin : téléchargement de `phyrexian-foundry.pdf`, puis message « PDF prêt. Imprime-le à 100 %, sans ajustement. » Libérer l'adresse avec `URL.revokeObjectURL`.
- Cartes absentes : prévenir avant l'export qu'elles n'y seront pas.
- Textes dans `src/i18n/fr.ts`.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Parcours complet, réseau simulé : coller `10 Sol Ring`, préparer, créer → un fichier téléchargé qui commence par `%PDF`, avec 2 pages.
2. Arrêt pendant le travail → aucun fichier, bouton de nouveau disponible.
3. Erreur : image en 404 → message, liste conservée.
4. Clavier : parcours complet sans souris.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
