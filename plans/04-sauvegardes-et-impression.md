# Plan 04 — Sauvegardes et impression

## Objectif et prérequis

Après les plans 01 à 03, réaliser le parcours complet : enregistrer, reprendre et imprimer un deck en conservant exactement ses choix et les images originales sélectionnées.

## Sauvegardes

- Créer la bibliothèque avec grille et liste, couverture de commandant ou choisie, identité couleur, recherche et progression du chargement. Les noms longs restent lisibles et leur texte complet reste accessible.
- Enregistrer et rouvrir quantités, tokens, éditions, faces, choix par exemplaire, cartes personnalisées, dos et couverture. Reprendre une préparation interrompue sans remplacer les choix déjà faits.
- Importer les JSON desktop version 1 avec leurs dossiers `*_assets` et exporter un format portable contenant les images personnalisées nécessaires. Contrôler les chemins, le format et la taille des fichiers et signaler toute ressource manquante.
- Définir une persistance adaptée au mode d’utilisation et une sauvegarde explicite portable. Traiter les quotas et la suppression possible des données du navigateur, sans présenter son stockage comme une sauvegarde garantie.

## PDF

- Adapter le moteur Python existant et ses tests derrière un service d’export asynchrone : progression, annulation, erreurs, nom du fichier et téléchargement. Les images sélectionnées à pleine définition alimentent le PDF ; les miniatures d’interface n’entrent jamais dans l’impression.
- Conserver A4 210 × 297 mm, grille 3 × 3, carte 63,5 × 88,9 mm, espacement 0,508 mm et repères de découpe. Fournir une consigne d’impression à 100 %.
- Préserver les éditions par exemplaire, les tokens, les cartes à deux faces, le recto verso aligné pour retournement bord long, le dos Magic et les dos personnalisés.
- Signaler les visuels insuffisants et les variantes disponibles sans modifier le choix. Refuser un export incomplet lorsqu’une image requise manque ; proposer une correction explicite.

## Vérifications et critères de fin

- Tests de sauvegarde et restauration après fermeture, import desktop et export portable, images absentes ou déplacées, caractères spéciaux et quotas.
- Contrôler les dimensions internes et la position des pages et cartes, les originaux et leur rendu raster, les quantités, tokens, faces, dos, copies différentes et erreurs.
- Vérifier l’alignement par des impressions physiques recto verso à 100 %, en documentant imprimante et paramètres. Aucune validation physique ne sera déclarée sans exécution réelle.
- Un deck représentatif est importé, édité, sauvegardé, rouvert puis exporté sans perte de choix ni de qualité d’image.

## Transmission

Fournir au plan 05 les fichiers de référence, jeux de tests, méthodes de comparaison et limites éventuelles de stockage ou d’impression.
