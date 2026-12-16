# Suivi de validation du plan 03

La préparation web utilise les originaux du moteur et des miniatures distinctes pour l’écran. Elle ne génère pas encore de PDF : cet export est prévu au plan 04. Les opérations d’ajout à un deck sont transactionnelles et gardent le job précédent ; la sauvegarde durable après arrêt du serveur relève aussi du plan 04.

Des tests Playwright simulant les fournisseurs vérifient l’import, la progression, l’arrêt, les changements d’édition par exemplaire et par face, les images personnalisées, la vue qualité et le retour des filtres. Des jeux synthétiques de 100 et 250 cartes et une galerie de 2 100 éditions sont exercés localement. Les temps de préparation simulée et recherche mesurés sont dominés par le polling et ne sont pas un benchmark de défilement ni une mesure en conditions réelles.

Points à valider avant de déclarer l’étape définitivement achevée : tests de compréhension avec utilisateurs, audit manuel lecteur d’écran et tactile sur appareils réels, mesure de fluidité et de mémoire avec grandes listes sur plusieurs machines, vérification exhaustive WCAG, et contrôle des interactions sur les configurations réelles. L’export PDF est désormais couvert par le [plan 04](validation-plan-04.md). Les conditions des fournisseurs et la parité avec tous les comportements desktop ne sont pas certifiées par ces tests.

## Vérifications complémentaires du 13 décembre 2026

- Une préparation réelle de `1 Sol Ring`, avec cache temporaire et langues FR/EN, a terminé en 2,89 s : 337 impressions, une image française de 744 × 1 039 pixels (environ 297 DPI), servie par l’API en HTTP 200. C’est une mesure isolée, pas une preuve de parité ou de débit sur un deck entier.
- Les tests Chromium et axe couvrent le dialogue en thèmes sombre et clair, Échap et retour du focus, zoom CSS simulé à 200 % et tactile simulé en 390 × 844. Ils ne constituent pas une certification WCAG ni un test réel avec lecteur d’écran ou appareil tactile physique.
- Microbenchmark Playwright/Chromium headless, réseau et images simulés, 100 et 250 cartes, grille et liste, 120 images par essai et viewport 1 440 × 900. Comparaison à l’identique avec et sans virtualisation : à 250 cartes, pic de 3 876 éléments DOM sans virtualisation, 1 214 en grille et 855 en liste avec virtualisation. Les intervalles médians et p95 restent autour de 16,7–16,8 ms ; aucun gain de fluidité significatif n’a été démontré dans cet essai limité à environ 60 Hz. Commande reproductible dans `frontend/tests/scrollperf.spec.ts`. Images de 1 pixel, donc non représentatives des textures réelles ; la mémoire et le défilement sur plusieurs machines restent à mesurer.
- L’outil d’automatisation native du navigateur n’a pas pu démarrer dans cette session ; les interactions ont été vérifiées par tests Playwright. Aucun test de compréhension avec d’autres utilisateurs n’a été effectué.

## Écran de préparation, passe du 16 décembre 2026

Cette passe termine le parcours « Importer → Préparer » de la [feuille de route](../plans/feuille-de-route.md), section 2, à partir de l’écran Windows v1.5.6 (`gui.py`).

### Ce que fait l’écran

- **Import.** Après le lancement, les paramètres se replient en une ligne, par exemple « Prochaine préparation : Decklist · 2 lignes · FR + EN · tokens inclus ». « Afficher les paramètres » les rouvre.
- **Progression.** Étape et compteurs, temps écoulé puis durée totale fournie par le serveur, journal des phases, avertissements consultables, arrêt demandé puis confirmé. Une préparation arrêtée ou échouée peut être reprise sur la même liste en gardant les éditions déjà choisies. Un court signal sonore marque la fin d’une préparation d’au moins 5 s, et le titre de l’onglet affiche « ✓ Deck prêt » s’il était masqué.
- **Deck.** Résumé du bureau : impressions introuvables, cartes hors tokens, avec tokens et cartes différentes. Recherche FR/EN, filtres par type, grille de 3 à 8 cartes par ligne (seuls les nombres qui tiennent sont proposés) ou liste avec agrandissement au survol. Chaque tuile montre le DPI de l’exemplaire le plus faible, les notes, les flèches ‹ › d’édition selon les filtres, la quantité (−, saisie, +), le choix d’édition, le retrait avec confirmation et les faces d’une carte double face. Une carte retirée reste réajoutable.
- **Filtres d’éditions.** Partagés entre le deck et la fenêtre : Full art ou Foil, 200 DPI ou plus, FR/EN et extension par code et langue. « Appliquer à tout le deck » change seulement les cartes présentes dans l’extension et peut être annulé.
- **Qualité.** Bandeau, vue qualité qui rend ensuite la recherche et le type filtrés, détails par carte. « Mesurer les variantes » mesure d’abord les éditions françaises, 48 au plus et 3 à la fois. La proposition indique DPI, extension, langue, gain, source et comparaison partielle. « Utiliser cette variante » ne remplace que les exemplaires sous 200 DPI ou sans visuel.
- **Fenêtre d’édition.** Exemplaires, aperçu, faces, filtres, extension, aléatoire ciblé ou pour tous, visuel personnalisé, lien Scryfall et retrait. « Carte précédente », « Appliquer et passer à la carte suivante » (Ctrl+Entrée) et, sur la dernière carte, « Appliquer et passer à l’impression ». Entrée applique, y compris depuis une vignette, et Échap annule. Un échec laisse la fenêtre ouverte avec les choix.
- **Étapes.** La navigation et l’écran d’impression indiquent désormais tous deux l’étape 02 pour l’impression.

### Écarts assumés avec le bureau

| Web | Bureau | Raison |
|---|---|---|
| Une carte retirée, par la corbeille ou en saisissant 0, passe dans « Cartes retirées de l’impression », d’où elle se réajoute. Le bouton − s’arrête à 1. | Le bouton − descend à 0 et la tuile reste affichée pour réajouter ; le retrait explicite la masque. | Un seul chemin de retrait, toujours confirmé et réversible, sans nouvelle recherche. |
| Le filtre 200 DPI garde les éditions pas encore mesurées et s’ignore s’il masquerait tout. | Les éditions sont mesurées pendant la préparation. | Le web mesure à la demande pour limiter les téléchargements. |
| Les faces se choisissent par exemplaire. | Par carte. | Sur-ensemble : un même réglage pour tous reste possible. |
| « Utiliser cette variante » ne touche que les exemplaires trop faibles. | Remplace la sélection. | Un choix déjà correct n’est jamais modifié sans action. |
| Les visuels personnalisés et le lien Scryfall restent toujours visibles dans la fenêtre. | Selon les filtres ou la qualité. | L’utilisateur retrouve toujours son visuel et une source externe. |
| Le journal des phases est mesuré par la page ; la durée totale vient du serveur. | Mesures du processus local. | Le serveur ne publie que la durée totale. |
| Signal sonore synthétisé par le navigateur. | Son Windows `Unlock.wav`. | Pas de fichier système ; le navigateur peut le bloquer. |
| « Continuer vers l’impression ». | « Continuer vers la génération PDF ». | Libellé de l’étape web suivante. |

Le nettoyage sélectif du cache, absent lors de ce bilan, a été ajouté et testé au [plan 07](validation-plan-07.md).

### Vérifications

- `frontend/tests/preparation.spec.ts` simule le serveur et vérifie : flèches d’édition et filtres de langue, quantité et confirmation du retrait à zéro, retrait partiel et retour du focus, enchaînement des cartes jusqu’à l’impression, Entrée et Échap, extension appliquée puis annulée, mesure et variante conseillée, durée et journal, colonnes proposées et tuile mobile, échec d’application, combinaisons de filtres avec mesure en attente et aléatoire, reprise d’une préparation arrêtée, agrandissement en liste. Le scénario de validation de la feuille de route y figure : un terrain de 2 100 éditions et 6 exemplaires dont seul le sixième change, retour à la carte précédente, puis token et impression.
- Contrôles du README réussis : 133 tests Python (1 ignoré), Ruff, Pyright, TypeScript, compilation Vite et 47 scénarios Chromium, les 12 mesures de défilement étant ignorées sans `BENCH_SCROLL`.
- Captures relues à 1 440 × 900 en thèmes sombre et clair, à 1 280 × 800 et à 390 × 844 : grille, liste, filtres, qualité, vue qualité, fenêtre à 1 et 8 exemplaires, retrait et progression. Corrigés à cette occasion : l’aperçu qui recouvrait la liste des exemplaires, le bandeau de la vue qualité caché sous la barre collante, la barre d’outils qui débordait du panneau sur mobile, les actions de tuile sur deux lignes et les nombres de colonnes impossibles.

### Non vérifié

- Lecteur d’écran et appareil tactile réels, navigateurs autres que Chromium, aperçu des originaux sur écran haute densité, son de fin selon les navigateurs.
- Préparation réelle d’un deck de 100 cartes auprès des fournisseurs, dont l’objectif de 2 minutes : non mesurée, les fournisseurs n’étant pas accessibles depuis l’environnement de cette passe.
- Les tests locaux ont tourné avec Vite 8.4.3, la politique d’âge minimal de pnpm refusant la version 8.4.4 verrouillée. Le fichier de verrouillage n’a pas été modifié.
