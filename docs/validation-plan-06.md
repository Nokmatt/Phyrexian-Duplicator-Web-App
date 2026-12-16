# Plan 06 · Préparation de six decks de 100 cartes

**Mise à jour.** Le [plan 07](validation-plan-07.md) contrôle les téléchargements depuis Chromium, corrige les jetons en double et distingue les aventures des cartes à deux faces. Les valeurs ci-dessous précèdent ces corrections.

**6/6 sous deux minutes à froid** sur le moteur web local. Moyenne de 83,37 s, médiane de 83,16 s. Les six mesures de référence sur `8431188` ont atteint la récupération des visuels en 489,44 s en moyenne, puis échoué en fin de sauvegarde. La réduction de 83,0 % concerne le temps observé jusqu’à la fin de chaque essai. La référence ne produisait aucun deck prêt à rouvrir dans ces conditions.

## Résultats du 16 décembre 2026

Les temps sont en secondes. « Première » correspond à la première entrée publiée par le moteur, avant affichage dans le navigateur. Les deux colonnes « À froid » partent de répertoires neufs. « À chaud » est la relance immédiate du même lien avec le nouveau moteur. La durée du PDF est mesurée séparément. Chaque deck contient 100 cartes hors jetons.

| Deck | À froid avant¹ | À froid après | Gain observé | Première avant → après | À chaud | Tokens | Éditions | PDF |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Moxfield 1](https://moxfield.com/decks/uCkGZGl0OECSXkgz_zfluA) | 543,33 | 94,53 | 82,6 % | 10,21 → 11,15 | 6,81 | 15 | 8 423 | 3,49 |
| [Moxfield 2](https://moxfield.com/decks/6SJiDf4NbECNaAU5mjmp5A) | 511,60 | 74,28 | 85,5 % | 20,32 → 23,26 | 5,84 | 5 | 8 439 | 3,04 |
| [EDHREC 1](https://edhrec.com/deckpreview/asni1QH7R4ouvws2ycflzg) | 438,41 | 83,98 | 80,8 % | 3,03 → 3,23 | 5,57 | 5 | 7 608 | 3,28 |
| [EDHREC 2](https://edhrec.com/deckpreview/V06Co5KNtE12Rxa8-LpfoA) | 568,71 | 82,33 | 85,5 % | 9,39 → 25,85 | 9,42 | 11 | 11 162 | 2,47 |
| [Archidekt · Raffine Control](https://archidekt.com/decks/29329382/raffine_control) | 505,00 | 86,37 | 82,9 % | 2,65 → 1,80 | 6,03 | 10 | 10 286 | 3,14 |
| [Archidekt · WUBRG Dance of the Elements](https://archidekt.com/decks/23952721/wubrg_dance_of_the_elements) | 369,57 | 78,74 | 78,7 % | 2,97 → 3,31 | 4,87 | 9 | 4 128 | 3,50 |

¹ Le premier appel Moxfield a d’abord expiré au bout de 30,05 s sur IPv6. La ligne utilise la nouvelle exécution complète de la référence isolée. Les manifestes JSON dépassaient le plafond de 32 Mio. Avec les données intégrales, le plafond passe à 160 Mio pour le JSON décompressé. Le ZIP reste limité à 256 Mio et chaque original à 32 Mio. Aucun avantage de cache après changement de version.

## Où passe le temps

Temps cumulés dans les appels HTTP, en secondes, avant → après. Ils incluent les lectures réseau de métadonnées et les en-têtes des téléchargements en flux. Les opérations simultanées se chevauchent. Additionner les cases ne donne donc pas la durée réelle. Les appels sous « Import » comprennent, le cas échéant, la résolution du lien source par EDHREC.

| Deck | Import | Gatherer | Scryfall API | Hôtes d’images | Requêtes Gatherer | Requêtes Scryfall API |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0,22 → 0,45 | 184,82 → 50,66 | 53,13 → 6,72 | 10,96 → 2,09 | 491 → 319 | 309 → 68 |
| 2 | 0,48 → 0,18 | 212,34 → 40,06 | 58,02 → 4,01 | 9,04 → 1,66 | 387 → 267 | 199 → 47 |
| 3 | 0,56 → 0,45 | 222,28 → 50,22 | 62,21 → 3,73 | 16,77 → 1,85 | 474 → 299 | 263 → 44 |
| 4 | 0,69 → 0,38 | 203,20 → 43,05 | 62,87 → 5,27 | 11,81 → 2,06 | 417 → 284 | 223 → 58 |
| 5 | 0,20 → 0,19 | 212,41 → 42,82 | 50,26 → 4,72 | 9,56 → 1,82 | 450 → 291 | 241 → 63 |
| 6 | 0,34 → 0,24 | 190,29 → 50,15 | 47,30 → 3,43 | 15,16 → 2,07 | 455 → 265 | 256 → 39 |

Durées internes cumulées sur la branche optimisée, en secondes. « Originaux » inclut la réception du corps, le contrôle et le premier rendu des miniatures. « Attente » regroupe les délais entre départs sur tous les travailleurs. Le temps de sauvegarde inclut des écritures en arrière-plan. Ces colonnes se recouvrent.

| Deck | Import complet | Attente Gatherer / Scryfall | Choix | Originaux | Dont contrôle | Dont miniatures | Points de reprise | Brouillon vérifié |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0,569 | 318,320 / 31,090 | 0,017 | 12,292 | 5,904 | 2,857 | 6,782 | 2,884 |
| 2 | 0,278 | 283,902 / 21,799 | 0,018 | 10,632 | 5,000 | 2,127 | 5,348 | 2,487 |
| 3 | 0,552 | 310,870 / 17,441 | 0,016 | 11,513 | 6,092 | 2,895 | 3,212 | 2,366 |
| 4 | 0,414 | 295,757 / 27,148 | 0,023 | 10,406 | 5,231 | 2,270 | 8,208 | 3,542 |
| 5 | 0,202 | 306,650 / 27,674 | 0,021 | 11,030 | 5,654 | 2,733 | 6,336 | 2,727 |
| 6 | 0,298 | 273,312 / 17,245 | 0,008 | 12,186 | 6,531 | 2,838 | 3,963 | 2,094 |

## Fidélité des données et de l’impression

| Deck | Gatherer / Scryfall | Originaux distincts | Visuels manquants | Avertissements | Pages A4 | Faces contrôlées |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3 529 / 4 894 | 112 | 0 | 24 | 13 | 117 |
| 2 | 3 683 / 4 756 | 88 | 0 | 6 | 12 | 106 |
| 3 | 3 340 / 4 268 | 108 | 0 | 21 | 13 | 110 |
| 4 | 4 732 / 6 430 | 90 | 0 | 15 | 13 | 111 |
| 5 | 4 492 / 5 794 | 98 | 0 | 18 | 13 | 110 |
| 6 | 1 765 / 2 363 | 113 | 0 | 15 | 13 | 113 |

Les six essais portent sur **600 cartes, 55 jetons et 50 046 propositions d’édition**. Une même édition peut apparaître sur plusieurs lignes ou plusieurs decks. Les 609 originaux correspondent à la somme des identifiants de fichiers distincts par deck, pour 608 empreintes distinctes comptées de la même façon. Le relevé local `.cache/plan06/controle-originaux.csv` contient 615 lignes avant multiplication par les quantités.

- **Réseau réel avant et après.** Aucun identifiant d’édition perdu ou ajouté. Les noms, quantités, sections, producteurs de jetons et 609 empreintes SHA-256 des fichiers d’origine concordent. Les 99 avertissements `provider_incomplete` sont présents dans les deux séries. Ils indiquent une recherche partielle chez un fournisseur, même quand un visuel a été trouvé. On ne peut pas en déduire que les catalogues en ligne sont exhaustifs.
- **Variabilité des sources.** L’ordre des propositions a changé sur six lignes entre les deux séries en ligne. Il s’agit de Mountain et Seething Song sur le deck 2, Mosswood Dreadknight sur le 3, Mountain et Wear // Tear sur le 4, Teferi’s Ageless Insight sur le 5. Seule la sélection automatique de Mosswood Dreadknight a changé. Gatherer présente deux entrées de même date dont les adresses des faces sont inversées. Les deux fichiers renvoyés sont identiques octet pour octet (SHA-256 commençant par `da90b73a238b`). Le PDF contient donc deux fois le même visuel pour cette carte, un doublon déjà présent dans les données de référence. Avant impression, choisir une seule face dans le sélecteur. Changer la règle de dédoublonnage modifierait les exemplaires imprimés et sort du périmètre de cette optimisation.
- **À réponses identiques.** Le moteur séquentiel de `8431188` a été rejoué hors ligne sur les données des six essais optimisés. Aucun appel manquant. Les identifiants dans l’ordre, les empreintes des adresses d’impression, les quantités, les choix par exemplaire, les faces, les producteurs, les dimensions, les DPI et les avertissements sont identiques. La comparaison porte sur ces données métier. Les objets internes des deux moteurs ont évolué. Sur le nouveau moteur, l’empreinte des entrées complètes concorde entre la mesure froide et la mesure chaude pour chacun des six decks.
- **Définition disponible.** Les 301 fichiers Scryfall sélectionnés sont des PNG de 744 ou 745 × 1 040 pixels. Sur trois fiches Gatherer examinées, `default` fournit le grand PNG de la carte. La ressource `set-large` représente le symbole d’extension. Le PNG de grande taille ne garantit pas la netteté d’un scan. Le moteur conserve le statut `lowres`. Douze faces sélectionnées, comptées par ligne, mesurent moins de 200 DPI à la taille d’impression. Elles proviennent des mêmes fichiers avant et après. Si le meilleur format manque, le moteur propose une alternative mesurée, sans changer le choix de l’utilisateur.
- **PDF.** La séquence des empreintes SHA-256 des fichiers sélectionnés, en développant les quantités et les faces, concorde pour les 667 emplacements avant et après. Les six PDF générés ont été rouverts et contrôlés sur **77 pages A4 et 667 faces**. Vérification des dimensions de 180 × 252 points (63,5 × 88,9 mm), de l’espacement de 1,44 point (0,508 mm), des positions et des pixels des originaux intégrés. Les tests de référence complètent ces essais pour les JPEG, la transparence, l’orientation EXIF, le recto verso, les miniatures et le rendu à 300 DPI. Le contrôle utilise les originaux et des références figées. Il n’existe pas six PDF de référence issus du parcours en ligne défaillant de l’ancienne version.

### Visuels par défaut sous 200 DPI

| Deck | Environ 106 DPI | Environ 80 DPI |
| --- | --- | --- |
| Moxfield 1 | Llanowar Elves | Biorhythm, Dosan the Falling Leaf |
| EDHREC 1 | Rise of the Witch-king | Miren, the Moaning Well |
| EDHREC 2 | — | Jinxed Choker, Loxodon Peacekeeper, Rust Elemental, Transcendence, Rainbow Vale, Cinder Giant, Confusion in the Ranks |

Les trois autres decks n’ont aucune face sous ce seuil. Ces douze images proviennent de Gatherer. Pour les remplacer, vérifier les autres impressions proposées dans le sélecteur avant l’export.

## Pourquoi la préparation est plus rapide

1. **Moins d’allers-retours.** Sur les six liens, Gatherer passe de 2 674 à 1 725 requêtes et l’API Scryfall de 1 491 à 319. Les 308 téléchargements Gatherer et 301 téléchargements Scryfall sont conservés. Une page de langue déjà reçue ne remplace la recherche Gatherer que si son exhaustivité est vérifiable. Les recherches Scryfall regroupent les noms, vérifient la pagination et complètent les réponses incomplètes. Les cartes liées sont demandées par lots d’identifiants exacts.
2. **Traitement en parallèle avec ordre conservé.** Les recherches et téléchargements ont des files de taille bornée et des sessions HTTPS persistantes par travailleur. Les contrôles d’hôte, d’adresse publique et de certificat restent actifs. Les tâches peuvent finir dans le désordre. La publication et la reprise conservent l’ordre du deck.
3. **Moins de copies.** Les points de reprise regroupent les écritures. Les originaux vérifiés peuvent être partagés par lien physique sur le même volume, avec copie si nécessaire. Pour le premier Moxfield, la dernière réponse de suivi passe de 69 851 939 octets en 2 048 ms à 4 814 octets en 0,13 ms. Cette mesure compare l’ancien instantané complet au dernier incrément avec curseur. L’index final et les détails d’édition chargés à la demande restent des transferts distincts.
4. **Affichage et export distincts.** Le navigateur affiche les noms dès la lecture du deck. Il reçoit les cartes par incréments, puis les éditions détaillées à l’ouverture du sélecteur. Les miniatures réduites de Scryfall restent dans la galerie. Lors du choix, le moteur mesure l’original. Seul l’original validé alimente l’export, qui prépare les images en parallèle par page.

Les six essais de référence et les six essais finaux à froid n’ont reçu **aucun HTTP 429**. Une série intermédiaire a rencontré trois limitations côté Scryfall. Le délai partagé de 500 ms court désormais après la réponse précédente. En cas de 429, les travailleurs respectent l’attente indiquée par le fournisseur et une pause minimale de 30 s. Voir les [limites Scryfall](https://scryfall.com/docs/api/rate-limits) et les [lots de 75 identifiants au plus](https://scryfall.com/docs/api/cards/collection), consultés le 16 décembre 2026.

## Comparaison avec Phyrexian Duplicator Windows

Même poste et mêmes liens Moxfield, avec l’application Windows v1.5.6 et des caches neufs. Les durées Windows distinguent la fin de la préparation et la fin des vérifications en arrière-plan. Les essais sont successifs et le premier a rencontré une limitation de débit.

| Moxfield | Préparation Windows | Avec vérifications | Web | Lignes hors jetons au même choix | Fichiers communs au même SHA-256 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 164,86 s | 165,46 s | 94,53 s | 96/96 | 102/102 |
| 2 | 135,14 s | 135,39 s | 74,28 s | 83/83 | 87/87 |

Les 179 lignes hors jetons ont le même ensemble d’éditions et le même choix par défaut. Les empreintes des listes ordonnées d’adresses concordent pour 96/96 et 81/83 lignes. Les deux autres présentent des variations d’ordre sur les requêtes réelles.

**Écart historique sur les jetons.** Les deux decks web contiennent deux entrées Treasure, contre une sur Windows, ce qui ajoute 98 propositions répétées par deck. En comparant par nom, les choix de jetons concordent pour 4/14 puis 3/4 noms. La version web de référence avait déjà ce comportement. Pour préserver les données, cette optimisation conserve la règle web. Les PDF des deux applications ne peuvent donc pas être considérés comme interchangeables sur ces listes. La parité du moteur PDF est testée à entrées égales.

## Objectifs à suivre

- **Préparation à froid et PDF** atteints sur les six liens. L’essai le plus long reste 25,47 s sous la cible de 120 s. L’export le plus long prend 3,50 s.
- **Première carte publiée sous 5 s** pour 3/6 decks. Les trois autres commencent par Forest ou Island, avec 2 176 à 2 208 propositions. L’affichage du nom est anticipé, mais l’image attend la résolution complète de cette ligne. La première publication passe notamment de 9,39 à 25,85 s sur le deuxième EDHREC. Cette mesure ne garantit pas le délai du premier rendu dans le navigateur.
- **Relance à chaud sous 5 s** pour 1/6 decks, de 4,87 à 9,42 s. La validation du brouillon et les écritures de reprise restent coûteuses. Garder les contrôles d’intégrité et profiler ces deux étapes avant une nouvelle optimisation.
- **Miniatures déjà en cache.** Sur 150 lectures de 30 images locales réelles, médiane de 0,46 ms et 95ᵉ percentile de 6,04 ms, au-dessus de la cible de 5 ms pour les lectures les plus lentes. Le volume effectivement transféré pour 30 vignettes en réseau réel reste à mesurer.


## Méthode et reproductibilité

Les essais web utilisent Windows 10 (19045), Intel Core i7-6700K à 4 GHz, 8 processeurs logiques, environ 20 Gio de RAM, Python 3.13.18, requests 2.34.2, Pillow 13.0.0, ReportLab 5.1.3 et pypdf 7.4.0. Accès HTTPS réel depuis le poste, sans débit artificiel. Le débit d’accès et l’état des CDN ne sont pas contrôlés. Les caches vides sont ceux de l’application. Les résolveurs du système et les caches des serveurs restent hors du contrôle de l’essai.

- Les deux versions web utilisent la même liste de liens, les deux langues, les tokens, les mêmes fournisseurs et l’écriture des points de reprise. Le chronomètre part avant l’import du lien et inclut le traitement de la dernière carte, la publication des tokens et la sauvegarde automatique. Les chiffres mesurent le service Python local. Le rafraîchissement du navigateur, la création du PDF et l’analyse du PDF sont hors chronomètre de préparation.
- Chaque deck dispose d’un répertoire temporaire indépendant. Les séries réseau sont successives pour ne pas additionner les débits de deux applications. Chaque ligne représente une mesure par condition. La comparaison décrit ce poste, ces six decks et ces réponses. Elle ne garantit pas un temps maximum pour toute connexion.
- Les limites restent à quatre départs par seconde et cinq requêtes simultanées pour Gatherer, deux départs par seconde pour l’API Scryfall. Une série intermédiaire de mesures a donné 131,66 / 104,89 / 126,33 / 111,79 / 121,42 / 122,00 s. Elle a motivé la réutilisation des pages de langue complètes déjà présentes dans les fiches Gatherer, la pagination des premiers terrains en parallèle et le partage des entrées sérialisées avec le brouillon final.
- Les rapports détaillés sont générés sous `.cache/plan06/<série>/` et restent hors de Git. Les originaux et PDF de chaque essai sont temporaires. Le banc de référence a chargé le moteur extrait de `8431188` en tête du chemin des imports. L’ancien échec de sauvegarde empêche la mesure à chaud de référence et l’export réel direct de cette version.

Commandes PowerShell depuis la racine du dépôt web pour reproduire les contrôles sur la branche actuelle. La série réelle sollicite les services externes. Utiliser un libellé distinct pour chaque série à conserver.

```powershell
.venv\Scripts\python.exe -m tools.benchmark_preparation --cards 100 --poll-ms 200
.venv\Scripts\python.exe -m tools.benchmark_preparation --cards 100 --prints 35 --tokens 8 --land --latency-gatherer-ms 10 --latency-scryfall-ms 10 --latency-image-ms 12 --connection-ms 8 --poll-ms 200
$env:PHYREXIAN_PERF = '1'
.venv\Scripts\python.exe -u -m tools.benchmark_live mesure --warm
```

Pour isoler un deck, insérer son numéro entre `mesure` et `--warm`. Les adresses de référence sont dans [le banc réel](../tools/benchmark_live.py). Le [banc Windows](../tools/benchmark_desktop.py) est facultatif et utilise l’environnement du dépôt desktop, depuis sa racine, avec son lanceur `tools/headless.py`.

## Coût local et navigation

Les deux scénarios ci-dessous sont synthétiques. Le banc crée les PNG de 750 × 1 050 px avant le chronomètre. L’essai optimisé ajoute des requêtes de progression toutes les 200 ms. La référence mesurait seulement la dernière réponse.

| 100 cartes | Avant | Après |
| --- | ---: | ---: |
| 30 éditions par carte, à froid | 5,474 s | 1,772 s |
| Même scénario à chaud | 4,869 s | 0,859 s |
| Dernière réponse de suivi | 1 615 126 octets en 27,96 ms | 1 147 octets en 0,06 ms |
| Export PDF à froid | 2,698 s | 0,786 s |
| 35 éditions, un terrain à 2 000 éditions, 8 tokens, latences simulées | 12,056 s | 1,920 s |
| Même scénario à chaud | 9,577 s | 1,101 s |
| Export PDF du scénario avec terrain | 2,534 s | 0,872 s |

Sur ces mesures, le plus gros lot de suivi pendant la préparation contient 20 860 octets et le plus long encodage prend 0,79 ms. La cible locale de 1,5 s à froid reste dépassée de 0,272 s sur le premier scénario. Les contrôles d’image, les miniatures et la vérification de la reprise sont inclus.

Les 61 scénarios Chromium passent. Deux parcours avec 2 100 éditions vérifient le téléchargement des miniatures Scryfall puis celui de l’original choisi, sur ordinateur et mobile simulé. Un passage complémentaire des 12 scénarios de défilement a utilisé 40 miniatures réelles réemployées, sans accès réseau externe. Avec 100 cartes et virtualisation, la grille affiche sa première image après 414 ms, la liste après 380 ms. Le 95ᵉ percentile entre images est de 16,8 ms dans les deux vues, avec un pic à 50,1 ms et aucun retour arrière observé. Ces essais utilisent Chromium 160.0.8195.19 et des données de deck simulées.

Les 152 tests Python passent, ainsi que Ruff, Pyright, la vérification TypeScript et la compilation de production. Les références de comparaison au bureau et les empreintes figées du moteur web sont conservées. Aucune impression papier, mesure au scanner ou validation sur une autre machine n’a été effectuée.
