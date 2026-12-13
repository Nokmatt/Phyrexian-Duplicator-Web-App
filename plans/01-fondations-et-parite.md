# Plan 01 — Fondations et parité

## Objectif

Établir un socle web local fiable et un inventaire vérifiable de la version Windows 1.5.6. Référence : `E:/MTG/git/Phyrexian-Duplicator` et https://github.com/Nokmatt/Phyrexian-Duplicator. Le présent dépôt ne contient initialement que son README. Ne pas modifier le projet desktop.

## Recherche UX et direction moderne

Avant de définir ou de construire l’interface, effectuer une recherche approfondie sur les pratiques UI/UX web modernes, en vérifiant les recommandations et les documentations disponibles à la date réelle de réalisation. Décembre 2026 sert de contexte initial : si le travail est effectué plus tard, rechercher les informations à jour à ce moment-là.

- Croiser plusieurs sources indépendantes et crédibles, en privilégiant les normes et documentations officielles, les travaux d’experts UX et les études ou tests utilisateurs. Indiquer pour chaque source son lien, sa date de publication ou de mise à jour si elle est disponible, et la date de consultation. Signaler les désaccords, les limites et les recommandations anciennes encore pertinentes.
- Étudier notamment la clarté immédiate du parcours, la hiérarchie visuelle, les interfaces de travail denses, la navigation, les formulaires, la recherche et les filtres, les grilles et listes de cartes, les fenêtres de sélection, les états d’attente et d’erreur, la réactivité et le confort sur ordinateur, mobile et au clavier.
- Inclure l’accessibilité, les contrastes, la lisibilité, le focus, le zoom, les lecteurs d’écran et les interactions tactiles. Vérifier les recommandations de performance et de stabilité visuelle avec des sources récentes.
- Traduire les constats en décisions concrètes pour Phyrexian Duplicator : parcours Importer → Préparer → Imprimer, palette noir charbon / blanc os / rouge, thème clair, composants, états et critères de validation. Une esthétique moderne doit rester claire et agréable tout en préservant les fonctionnalités et la qualité des images.
- Produire une synthèse consultable dans le dépôt, avec les sources, les choix retenus et leur justification, les points à valider par des tests utilisateurs et les propositions transmises au plan 03. Actualiser les sources au moment de l’implémentation si elles ont changé.

## Travail

1. Inventorier à partir du code, des tests et du README les parcours d’import, préparation, éditions par exemplaire, tokens, sauvegardes, images personnalisées, PDF et options d’interface. Noter les différences entre le comportement réel et la documentation. Constituer une matrice de parité avec une preuve et un test pour chaque fonction.
2. Définir les frontières entre interface navigateur, service Python, traitements asynchrones et stockage. Documenter les contrats versionnés pour un deck, une entrée, une impression, chaque face, les tokens, les sélections par exemplaire, les fichiers personnalisés, la progression, les erreurs, l’annulation et l’export. Conserver les identifiants de source et les choix explicites ; ne pas assimiler miniature et original.
3. Choisir et épingler les versions des outils après vérification de leur compatibilité et de leur maintenance : framework web accessible, service Python, tests d’interface et de PDF. Fournir lancement local, configuration par environnement, commandes de lint, typage et tests, et intégration continue reproductible. Éviter les secrets et données personnelles dans Git.
4. Rechercher les plugins et MCP disponibles avant d’en chercher de nouveaux : documentation, UX, tests navigateur, accessibilité, performance et GitHub. Comparer capacités, maintenance, provenance, coût et permissions. Documenter les outils retenus et leurs alternatives en CLI ; ne pas rendre le projet dépendant d’un plugin propre à un agent. Installer ou connecter uniquement les outils réellement utiles et dans les limites des autorisations disponibles.
5. Ajouter des agents et skills brefs et ciblés : UX/accessibilité, qualité d’impression, sources/performance et revue indépendante. Les invariants d’image et de PDF doivent être documentés une seule fois et référencés par les rôles concernés.
6. Documenter les hypothèses relatives à la publication, la confidentialité, les conditions des sources et les droits des visuels. Le développement local peut commencer avant le choix final du mode de déploiement ; ne pas présenter une analyse technique comme un avis juridique.

## Vérifications et critères de fin

- Recherche UI/UX réalisée à la date du travail, fondée sur plusieurs sources fiables et à jour, avec synthèse, références datées et décisions applicables au plan 03.
- Lancement local reproductible sur un poste propre et vérification automatisée minimale en CI.
- Contrats sérialisés et erreurs testés, incluant langues, faces et exemplaires distincts.
- Matrice de parité liée aux références et aux futurs tests ; aucun comportement de la version desktop n’est oublié par simple hypothèse.
- Liste des plugins/MCP examinés, outils retenus, permissions et méthodes alternatives documentés.
- Les plans 02 à 05 peuvent s’appuyer sur ces contrats sans inventer des règles concurrentes.

## Dépendances et transmission

Aucune dépendance préalable. Transmettre aux étapes suivantes la matrice, les contrats, la synthèse UX et ses sources, les commandes de développement et les invariants de qualité.
