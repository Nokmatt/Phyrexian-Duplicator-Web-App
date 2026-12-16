# Bilan des cinq plans au 16 décembre 2026

**Usage local en développement.** Les parcours principaux fonctionnent sur des jeux de test. La validation pour diffusion reste ouverte. Les chiffres ci-dessous décrivent ce poste et ces scénarios.

**Mise à jour du plan 06.** Les mesures historiques ci-dessous précèdent les optimisations. Sur le même poste, les six préparations de 100 cartes à cache vide prennent désormais entre **74,28 et 94,53 s**, l’export entre **2,47 et 3,50 s**. Les six PDF ont été contrôlés sur 667 faces. Les essais complémentaires de défilement avec des miniatures réelles atteignent 16,8 ms au 95ᵉ percentile en grille et en liste. Voir les [conditions, mesures avant/après et limites](validation-plan-06.md).

| Plan | Vérifié ou disponible | À confirmer |
|---|---|---|
| 01 · [Fondations](../plans/01-fondations-et-parite.md) | [Recherche UX](recherche-ui-ux.md), [architecture](architecture-fondations.md), [outils](outils-agents.md), versions verrouillées, scripts Windows et tests avec outils simulés | Double-clic sur un PC Windows vierge avec les téléchargements et droits réels |
| 02 · [Moteur](../plans/02-moteur-sources-et-images.md) | Imports, variantes FR/EN, tokens, cache, annulation et erreurs des fournisseurs couverts par des tests locaux. [Essais antérieurs en ligne](moteur-sources-images.md) | Comparer les résultats de plusieurs decks publics avec les mêmes decks desktop et mesurer les services réels |
| 03 · [Préparation](validation-plan-03.md) | Grille, liste, recherche, galerie par exemplaire, visuels personnalisés, navigation entre cartes, quantités et retraits, variantes conseillées, journal et reprise, clavier, axe, zoom et mobile simulés | Essais utilisateurs, lecteur d’écran, tactile réel, audit WCAG et préparation réelle chronométrée |
| 04 · [Sauvegardes et impression](validation-plan-04.md) | ZIP, reprise, ajouts, import desktop préparé, PDF, contrôles d’originaux et comparaison raster aux références v1.5.6 | Import desktop interrompu et personnalisations multifaces, parcours en ligne complet et impression physique |
| 05 · [Validation](../plans/05-validation-performance-et-livraison.md) | Suite locale, compilation, mesures hors ligne, vérification des sauvegardes volumineuses | Relecture indépendante finale, acceptation des écarts, droits des images et choix du déploiement |

La [matrice desktop](parite-desktop.md) reste la référence. Les flèches de la galerie changent de page d’éditions ; « Carte précédente » et « Appliquer et passer à la carte suivante » changent de carte. La recommandation de meilleure variante sous 200 DPI, le journal et les durées sont en place depuis la [passe du 16 décembre](validation-plan-03.md#écran-de-préparation-passe-du-16-décembre-2026) ; leur comparaison avec le desktop sur des decks réels reste à faire. Le téléchargement et l’ouverture du PDF dépendent du navigateur.

## Corrections et vérifications

- Une reprise pouvait annoncer sa fin avant validation de la nouvelle copie. Les tests de `tests/test_finished_drafts.py` bloquent volontairement cette validation, provoquent une panne d’écriture et annulent une ouverture. Le brouillon précédent reste récupérable en cas d’échec.
- L’ancien plafond de 16 Mio rejetait une sauvegarde manuelle alors que la reprise acceptait 32 Mio. Le plan 05 avait aligné les deux manifestes à 32 Mio. Le [plan 06](validation-plan-06.md) porte cette limite à 160 Mio pour conserver les grandes listes bilingues. Le contrôle porte sur le JSON décompressé. Le ZIP et les originaux restent contrôlés. L’ouverture valide et décompresse le contenu une seule fois.
- La première consultation de progression est immédiate. La suivante attend la réponse précédente. Une réponse antérieure à une demande d’arrêt ne réactive plus le bouton. Le témoin de sauvegarde peut évoluer sans redessiner une grille inchangée.
- La galerie pouvait planter sans `IntersectionObserver`. Les tests couvrent son absence et son fonctionnement normal avec 2 100 éditions. En mode de secours, les 30 premières vignettes sont demandées, avec au plus trois chargements simultanés dans le composant.

### Sauvegarde et impression sur visuels réels

Essai local sans réseau dans un dossier temporaire. Un point de reprise existant comportait 64 lignes, 89 exemplaires et jusqu’à 2 185 éditions sur un terrain. Ajout de 11 exemplaires de ce terrain en mémoire, avec un original du jeu comme dos de test. La source est restée intacte.

La sauvegarde échouait avant correction avec « Manifeste trop volumineux ». Après correction, le contenu des lignes relues était identique, y compris les choix par exemplaire. Les 65 originaux référencés avaient tous la même empreinte SHA-256. Les 100 exemplaires, dont une carte double face, ont produit **24 pages A4 recto verso**. Dernier essai local, 4,11 s pour enregistrer, 1,44 s pour rouvrir et 9,14 s pour le PDF. Ce test des moteurs de stockage et d’export ne couvre ni le téléchargement initial ni une impression sur papier.

## Mesures reproductibles

Windows 10 build 19045, Core i7-6700K, CPython 3.13, Node 26.12.1, Chromium 160.0.8195.19 sans interface, Playwright 1.66.0. Une exécution par configuration. La charge du poste peut varier. Les durées de préparation et d’affichage viennent de deux essais séparés et ne doivent pas être additionnées.

### Traitement serveur

```powershell
uv run --locked python -m tools.benchmark_preparation
```

Le script simule les fournisseurs et le transport HTTP, sans latence réseau. Chaque carte possède son propre PNG synthétique de 750 × 1 050 px, une édition française et aucun token. Le cache d’images est d’abord vide, puis conservé pour le même deck. Les contrôles de décodage, les écritures des points de reprise et le PDF recto sont réels. Le script compare les octets de chaque original et le nombre de pages. Durées en millisecondes.

| Cartes | Cache | Première carte publiée | Préparation complète | PDF | Requêtes image simulées | Originaux en octets |
|---:|---|---:|---:|---:|---:|---:|
| 25 | Vide | 23 | 967 | 809 | 25 | 117745 |
| 25 | Chaud | 12 | 660 | 776 | 0 | 117745 |
| 100 | Vide | 18 | 2546 | 2321 | 100 | 471033 |
| 100 | Chaud | 12 | 2587 | 2082 | 0 | 471033 |
| 250 | Vide | 15 | 7570 | 5648 | 250 | 1177563 |
| 250 | Chaud | 11 | 7607 | 5308 | 0 | 1177563 |

Le cache chaud supprime les téléchargements. À 100 et 250 cartes, ce test sans latence ne montre pas de baisse nette du temps total de préparation. Il reste à profiler les contrôles d’images et la persistance avant de conclure sur leur coût.

### Interface

```powershell
$env:BENCH_SCROLL = "1"
pnpm --dir frontend test --workers 1 --reporter=list
Remove-Item Env:BENCH_SCROLL
```

Viewport de 1 440 × 900, serveur Vite local, données simulées, PNG de 1 pixel. La première vignette est chronométrée du clic de préparation au décodage de la première image en grille, avant le passage éventuel en liste. La recherche cible la dernière carte puis ouvre son dialogue. Les intervalles entre images sont relevés sur 120 rafraîchissements par scénario. Le tas JavaScript est une estimation Chromium en fin de parcours, sans la mémoire totale du navigateur ni les textures réelles.


Résultats avec virtualisation. Toutes les durées sont en ms. La colonne « Avant » concerne la première vignette avant modification de la fréquence des requêtes. Le maximum intermédiaire précède l’isolation des mises à jour du témoin de sauvegarde. Les deux autres colonnes de défilement et le maximum final correspondent à la dernière exécution.

| Cartes | Vue | Avant | Première vignette | Recherche | Ouverture édition | Défilement p50 / p95 | Max. intermédiaire → final | Cartes montées au pic | Tas JS (Mo) |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 25 | Grille | 1451 | 201 | 43 | 16,7 / 16,8 | 16,8 → 16,8 | 25 | 16,1 |
| 25 | Liste | 1504 | 210 | 48 | 16,7 / 16,8 | 16,8 → 16,8 | 25 | 17,1 |
| 100 | Grille | 1438 | 254 | 118 | 16,7 / 16,7 | 50,0 → 16,8 | 72 | 18,2 |
| 100 | Liste | 1445 | 247 | 116 | 16,7 / 16,7 | 49,9 → 16,8 | 48 | 21,7 |
| 250 | Grille | 1440 | 384 | 197 | 16,7 / 16,8 | 233,3 → 16,8 | 72 | 21,7 |
| 250 | Liste | 1432 | 360 | 195 | 16,7 / 16,8 | 166,7 → 16,8 | 48 | 23,1 |

Sur 250 cartes, le DOM atteint 3 882 éléments sans virtualisation, 1 220 en grille et 861 en liste avec virtualisation. Aucun retour arrière du défilement n’a été observé. Les pics intermédiaires n’ont pas réapparu lors du dernier essai. Une seule passe par configuration sur des images de 1 pixel ne permet pas de garantir cette fluidité avec de vrais visuels. Pour la galerie de 2 100 éditions, la première vignette apparaît en 142 ms après le clic, ou 136 ms en mode de secours. La recherche d’une carte dans 250 entrées reste proche de 200 ms.

## Contrôles de cette passe

- **130 tests Python réussis**, y compris les références PDF et le scénario Windows simulé. Ruff et Pyright passent.
- **45 scénarios Chromium réussis**, dont 12 mesures explicites de défilement. Les vérifications TypeScript et la compilation Vite passent.
- Les commandes de test habituelles figurent dans le [README](../README.md). Les mesures supplémentaires nécessitent la variable `BENCH_SCROLL` ci-dessus.
- Aucun déploiement, test réseau des fournisseurs, essai sur PC vierge ou tirage papier pendant cette passe. Avant livraison, contrôler les deux faces en impression à 100 % sur bord long et consigner modèle d’imprimante, papier, pilote, dimensions et décalage constaté.
