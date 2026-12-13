# Plan 02 — Moteur, sources et images

## Objectif et prérequis

Après le plan 01, reprendre les comportements de la v1.5.6 derrière les contrats communs, sans importer d’interface Tk dans le service web. S’appuyer sur les tests existants et la matrice de parité. Séparer chaque fournisseur pour contenir les changements d’API ou les pannes.

## Travail

1. Adapter l’analyse des decklists et des exports existants, les quantités par défaut, commandants explicites, sections exclues et validations. Intégrer les liens publics Moxfield, Archidekt et EDHREC déjà pris en charge ; identifier clairement les erreurs d’import et permettre la saisie manuelle.
2. Rechercher les impressions Gatherer et Scryfall en respectant les langues sélectionnées, les éditions alternatives et Secret Lair, les noms alternatifs, les pages et les cartes multifaces. Conserver source, identifiants, langue, extension, numéro, faces et URIs. Préserver la priorité française ainsi que le choix explicite de l’utilisateur.
3. Reprendre la recherche des tokens associés et explicites, leurs variantes, quantités et éditions. Les sources peuvent être incomplètes : afficher les résultats et leurs limites, permettre l’ajout manuel et conserver les relations connues.
4. Concevoir les caches de métadonnées et d’images, dédupliquer les recherches et mesurer la taille réelle des données en masse avant tout choix de stockage. Respecter les consignes des fournisseurs, limiter les requêtes, gérer 429 et `Retry-After`, erreurs transitoires, fichiers `.part` et reprise HTTP vérifiée. Aucune boucle de relance agressive.
5. Enregistrer les originaux sous une identité stable et valider les fichiers ; distinguer explicitement original, miniature et image personnalisée. Mesurer les pixels et les DPI pour chaque face. Ne jamais substituer automatiquement une version plus floue ou une miniature à l’original sélectionné.
6. Fournir des opérations de préparation et de reprise en arrière-plan avec statut, événements de progression par étape, erreurs par carte et annulation. Les pourcentages utilisent seulement des totaux connus. Garantir que plusieurs requêtes identiques n’écrivent pas simultanément le même fichier.
7. Restreindre les sources et redirections des imports serveur, contrôler les tailles et formats des fichiers personnalisés, et protéger les accès réseau contre les destinations internes. Vérifier conditions d’utilisation et CORS en environnement réel ; journaliser sans exposer de secrets.

## Vérifications et critères de fin

- Tests hors réseau couvrant les formats de deck, langues, pages, fallback, noms alternatifs, cartes doubles, erreurs et annulation.
- Tests tokens et choix d’édition multiples, cache chaud/froid, déduplication, concurrence, reprise partielle et réponses 429.
- Comparaison des réponses et choix avec un corpus représentatif de la v1.5.6 ; mentionner les données non vérifiables ou indisponibles.
- Préparation accessible par les contrats du plan 01 ; progression réelle et originaux intacts.

## Transmission

Fournir au plan 03 les opérations de préparation et leurs événements, et au plan 04 les identifiants, fichiers originaux, faces et dimensions sélectionnés.
