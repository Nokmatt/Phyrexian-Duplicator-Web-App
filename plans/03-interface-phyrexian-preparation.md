# Plan 03 — Interface Phyrexian et préparation

## Objectif et prérequis

Après les plans 01 et 02, construire un parcours simple « Importer → Préparer → Imprimer » sans perdre les contrôles de la v1.5.6. Réaliser une maquette interactive des parcours avant de figer les composants, puis vérifier leur compréhension avec des utilisateurs.

## Travail

1. Créer les styles et composants communs : noir charbon, blanc os, rouge profond, gris chaud et thème clair. Prévoir des états explicites pour survol, focus, sélection, attente et erreur. Vérifier les contrastes WCAG 2.2 AA et ne jamais utiliser seulement la couleur pour transmettre un état.
2. Construire l’import par texte, fichier ou URL, les options FR/EN et tokens et les erreurs compréhensibles près des champs. Montrer les étapes et compteurs réels, la première carte dès qu’elle est disponible et le bouton d’arrêt ; garder l’interface utilisable pendant le travail.
3. Construire les vues grille et liste avec sections et compteurs, commandants explicites en premier, tokens à la fin, recherche bilingue et filtres par type, langue, extension, full art, foil et DPI. Reprendre les règles exactes des combinaisons et du repli sans résultat du desktop. Les filtres n’écrasent pas les choix existants.
4. Afficher nom, extension, coût de mana, image, quantité, DPI et actions essentielles ; permettre ajout, retrait et choix de carte ou visuel personnalisé. Préserver dimensions et proportions des images et un emplacement stable pendant le chargement. Les titres longs restent contenus et consultables intégralement.
5. Reproduire le choix d’édition pour un ou plusieurs exemplaires : éditions FR/EN, source, DPI, navigation, filtres, choix aléatoire ciblé ou pour tous, faces et images personnalisées. Conserver les choix indépendants, le focus et la position. Proposer le zoom au survol ainsi qu’une interaction équivalente au clavier et au tactile.
6. Reprendre les alertes et la vue qualité, avec une sortie explicite et restauration des filtres antérieurs en continuant vers le PDF. Prévoir une fenêtre dédiée si nécessaire, sans empêcher de revenir au deck.
7. Virtualiser les grilles et grandes listes sans perdre focus, état des exemplaires, recherche ou défilement. Donner la priorité aux cartes et éditions visibles. Mesurer avant et après.

## Vérifications et critères de fin

- Tests navigateur des parcours d’import et édition, erreurs, annulation et arrivée progressive des visuels ; aucun réseau obligatoire pour les tests automatisés.
- Scénarios de 100 et 250 cartes et d’une carte à plus de 2 000 éditions, filtres combinés, quantité et choix distincts par exemplaire, changement et retour des faces.
- Vérification clavier, lecteur d’écran, zoom, tactile, thèmes et différentes largeurs ; focus géré dans la fenêtre de choix.
- Validation visuelle de la palette et des parcours ; les originaux imprimables restent indépendants des miniatures.

## Transmission

Fournir au plan 04 les sélections utilisateur et les accès à la bibliothèque ; documenter au plan 05 les mesures et les écarts UX restant à vérifier.
