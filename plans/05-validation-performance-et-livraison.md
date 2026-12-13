# Plan 05 — Validation, performance et livraison

## Objectif et prérequis

Après les plans 01 à 04, établir la parité avec la v1.5.6, mesurer l’expérience et livrer une version web utilisable. Ne pas déclarer vérifié ce qui n’a pas été exécuté.

## Travail

1. Rejouer la matrice de parité : imports, langues, impressions, noms alternatifs, tokens, recherche, filtres, éditions par exemplaire, faces, images et dos personnalisés, bibliothèque, reprise, progression, annulation et PDF. Réparer les régressions avant livraison.
2. Exécuter lint, typage, tests unitaires, intégration et parcours navigateur ; vérifier les erreurs de chaque fournisseur, limites de réseau, reprises et contrôles de sécurité des fichiers et URL. Tester les sauvegardes desktop et les fichiers portables.
3. Comparer les PDF desktop et web : A4, dimensions 63,5 × 88,9 mm, espacement 0,508 mm, repères, ordre des cartes, tokens, exemplaires, faces et dos. Inspecter les originaux, les images intégrées et les rendus raster avec des tolérances justifiées. Documenter séparément les impressions physiques et leurs paramètres.
4. Mesurer des decks identiques à cache vide et chaud de 25, 100 et 250 cartes, plus un terrain à 2 000 éditions. Relever première carte visible, préparation complète, recherche, édition, p50/p95 du défilement, export, mémoire, taille du cache et nombre d’appels. Préciser machine, navigateur, réseau, versions et conditions ; distinguer données mesurées et objectifs.
5. Tester WCAG 2.2 AA : clavier, focus, lecteur d’écran, contraste, zoom, tactile, thèmes et tailles d’écran. Vérifier les interactions des listes virtualisées et des fenêtres modales. Faire tester les parcours par des utilisateurs représentatifs et consigner les problèmes constatés.
6. Vérifier les conditions et droits des fournisseurs pour l’usage envisagé. Choisir avec le propriétaire le mode de déploiement public, privé ou local avant publication, puis documenter configuration, données, limites, exploitation et récupération.
7. Faire une relecture indépendante, corriger les défauts retenus et publier un rapport : fonctionnalités couvertes, résultats, conditions de mesure, éléments non testés et limites restantes.

## Critères de fin

- Fonctionnalités de la matrice de parité couvertes ou écarts explicitement acceptés par le propriétaire.
- Tests automatisés et vérifications appropriées réussis ; qualité d’impression et performances comparées à des références identifiées.
- Mode de déploiement et autorisations clarifiés avant publication ; documentation permettant d’installer, lancer et utiliser le projet.
