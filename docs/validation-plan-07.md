# Plan 07 · Parité Windows et web

**16 décembre 2026 · Validation partielle.** On peut préparer les six decks témoins en moins de deux minutes dans Chromium à cache vide. On retrouve les mêmes cartes et les mêmes choix d’impression que Windows sur les deux Moxfield comparables. L’ensemble des fonctionnalités n’est pas encore certifié identique.

| Contrôle | Résultat observé |
| --- | --- |
| [Import sur réponses identiques](../tools/compare_imports.py) | 9/9 listes ordonnées identiques pour le nom, le rôle et la quantité |
| Préparations publiques en navigateur | 6/6 à froid sous 120 s. Mêmes données et mêmes originaux à chaud |
| Choix face à Windows, deux Moxfield | 197/197 lignes et 200/200 fichiers sélectionnés concordent |
| [Comparaison de l’exécutable et du moteur web](../tools/compare_release_pdf.py) | 10/10 documents, 24/24 pages identiques à 72 et 300 DPI |
| PDF issus des six liens dans Chromium | 660 faces sur 76 pages vérifiées contre les originaux web |
| [Transfert de sauvegarde](../tools/browser_migration.py) | Deux processus distincts, deux PDF de quatre pages conformes au résultat attendu à 300 DPI |
| Suite du projet web | 168 tests Python et 64 scénarios Chromium réussis, aucun ignoré. Ruff, Pyright, TypeScript et compilation Vite réussis |
| Tag Windows isolé | 528/532 tests réussis, 4 écarts d’empreintes des flux PDF. Aucun écart du rendu enregistré dans ces quatre cas |

## Reprise du 18 décembre 2026 · liste, attentes et export

Base web locale `34c022c` avec modifications en cours. Les mesures du 16 décembre ci-dessus restent historiques. Cette passe hors ligne complète les preuves sans modifier le verdict global des 49 groupes.

| Cas | Contrôle effectué | Résultat et limites |
| --- | --- | --- |
| F04 · liste | [Parcours Chromium](../frontend/tests/preparation.spec.ts) avec un nom long, quatre symboles, une alerte et deux exemplaires. Survol du texte, flèche, quantité, ouverture, retour du focus et retrait. | 48 px par ligne à 1 440 px en deux et trois colonnes. 73 px à 390 px en une colonne. La référence Windows impose 42 à 52 px sur ordinateur. Le presse-papiers externe reste à comparer. |
| F02, I04 · attente | [Réponses retardées](../frontend/tests/foundation.spec.ts), [reprise](../frontend/tests/library.spec.ts), changement d’édition, puis [soumission du PDF](../frontend/tests/print.spec.ts). | Vérification du message en attente et du retour des commandes après erreur. L’essai couvre la reprise et l’envoi en erreur, puis l’édition et l’export réussis. Son du PDF non évalué à l’oreille. |
| I05, J01, J03 · impression | [Migration hors ligne](../tools/browser_migration.py) sur la compilation Vite avec le module de session Windows v1.5.6. Contraste du lien de téléchargement contrôlé par axe dans les deux thèmes. | Deux processus locaux, deux ZIP intacts. Pour chaque export, 10 faces avec dos en miroir sur 4 pages conformes au rendu attendu à 300 DPI. Aucun tirage papier. |
| K02 · fluidité | [Microbenchmark](../frontend/tests/scrollperf.spec.ts) à 1 440 × 900, une série synthétique, deux workers, Chromium 160.0.8195.19. Inversion du sens aux limites pour conserver plus de 1 000 px de mouvement sur les listes courtes. | En liste avec virtualisation, médiane / p95 / max en ms pour 100 cartes = 16,7 / 16,8 / 33,4 et pour 250 cartes = 16,7 / 33,4 / 66,7. Aucun saut en sens inverse signalé. Ces données ne remplacent pas trois essais isolés avec de vraies images. |

Contrôles du projet web réussis sur le poste de développement, avec 168 tests Python, 71 scénarios Chromium dont les 12 mesures de défilement, Ruff, Pyright et compilation TypeScript/Vite. Dans une archive temporaire du tag Windows, le module `test_list_view.py` a donné 27 succès et un test ignoré. Les quatre cas de largeur de grille ont ensuite réussi lors d’un lancement ciblé. Les autres modules Windows, les fournisseurs en direct et les contrôles matériels ne font pas partie de cette passe.

## Référence et portée

- [Windows v1.5.6](https://github.com/Nokmatt/Phyrexian-Duplicator/releases/tag/v1.5.6), tag extrait par `git archive` au commit `faa00fee06eacee7ddc82bedbb01c5ed51842dfc`. Aucune modification du dépôt bureau. SHA-256 de l’exécutable vérifié avant l’appel de son générateur : `5bcca527f149dc923a33ca00a973d4c8909ce758786f6f4012ff0f7c703a84f8`.
- Web local sur `perf/plan-06-preparation`, base `8431188127065106348fe1c4a93241170549df78`. Empreinte avant la passe 07 `722d7d38461390d8fd29691778ae55ddc8326080fdf67dd0590e50863476ca90`, après `9ce828d3f02aca1e6b140e61e9b1f42fd0752e8b5bacdf02d78a6558a9d86e2c`. SHA-256 des lignes triées `chemin espace SHA-256-du-fichier`, jointes par LF sans saut final, fichiers Git suivis ou nouveaux hors exclusions, préfixes backend/, frontend/, tests/, tools/, install., start., uv. et pyproject. Les octets locaux incluent les fins de ligne locales.
- Windows 10 build 19045, i7-6700K, 8 processeurs logiques, environ 20 Gio de RAM, Python 3.13.18, Pillow 13.0.0, ReportLab 5.1.3, PDFium via pypdfium2 5.15.2, Chromium 160.0.8195.19. Les essais utilisent les environnements du poste, sans test de nouvelle installation sur Windows vierge.
- Lancement groupé de Tk interrompu par une exception native. Les 43 modules ont été exécutés séparément via le lanceur du projet, benchmark inclus. Pour les tests de chemins par défaut, exécution dans la copie isolée sans surcharge de répertoire. Les tests de référence ne sont ni modifiés ni régénérés.
- Les trois variantes de `test_pdf_matches_recorded_fingerprint` et `test_decklist_to_pdf_offline` échouent aussi avec ReportLab 5.1.2. Le diagnostic exhaustif des différences indique 210, 29, 29 et 11 champs de flux respectivement, sans différence dans les rendus de pages à 150 DPI ni dans le placement. L’origine exacte de la variation des flux reste indéterminée. Elle ne justifie pas de relâcher le contrôle.

## Les cinq parcours du plan

### 1 · Importer, préparer et imprimer

Le comparateur interroge chaque fournisseur une seule fois par réponse utile. La version Windows relit en mémoire les mêmes contenus et échoue si elle demande une URL non enregistrée. Seuls les pluriels `commanders` et `tokens` sont normalisés pour la comparaison. Les [six sources](../tools/benchmark_live.py) donnent 110, 88, 98, 94, 88 et 100 lignes brutes, jetons explicites compris. [War Games](https://archidekt.com/decks/3738599/war_games), [Federation Fleet](https://edhrec.com/precons/federation-fleet) et [Atraxa](https://edhrec.com/average-decks/atraxa-praetors-voice) en donnent 98, 90 et 91. Un commandant par deck. Les trois sources complémentaires sont testées à l’import uniquement.

Le [pilote du navigateur](../frontend/parity.cjs) utilise la compilation de production servie par FastAPI sur une adresse locale éphémère. Aucune interception des routes API. Une exécution à froid par lien, suivie d’une préparation avec le même cache. Départ au clic, arrivée quand le bouton d’impression est actif. Le délai du PDF s’arrête à l’apparition du lien, dont le fichier est ensuite téléchargé et contrôlé. Toutes les durées sont en secondes.

| Deck · 100 cartes hors jetons | Premier visuel visible | Prêt à froid | Prêt à chaud | PDF | Exemplaires jetons | Faces / pages | Avertissements de catalogue |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Moxfield 1 | 116,37 | 116,75 | 8,52 | 5,52 | 14 | 116 / 13 | 24 |
| Moxfield 2 | 77,03 | 77,42 | 8,03 | 4,98 | 4 | 105 / 12 | 6 |
| EDHREC 1 | 2,82 | 87,20 | 7,42 | 5,55 | 5 | 109 / 13 | 21 |
| EDHREC 2 | 17,79 | 82,88 | 10,35 | 4,56 | 7 | 107 / 12 | 15 |
| Archidekt 1 | 2,34 | 85,08 | 9,97 | 4,97 | 10 | 110 / 13 | 18 |
| Archidekt 2 | 2,91 | 80,68 | 6,07 | 4,97 | 9 | 113 / 13 | 15 |

Les six paires à froid et à chaud ont les mêmes lignes, identifiants ordonnés, choix, relations et empreintes des fichiers. Aucun HTTP 429 sur cette passe. Les avertissements `provider_incomplete` sont conservés. Une carte disponible ne prouve pas que le fournisseur a exposé toutes ses éditions.

**Premier visuel.** À 1 440 × 900, le test reproduisait une première carte visible à seulement 4,3 % pendant le travail. L’en-tête est désormais compact dès le repli des paramètres. Le test exige au moins 25 % de la première image à l’écran pendant qu’une autre carte attend. Sur un nouvel essai à 1 600 × 900, les deux Moxfield affichent leur première image à **23,40 et 33,24 s**. Prêts à froid en 114,01 et 77,91 s, à chaud en 12,52 et 9,19 s. PDF disponibles en 6,59 et 4,50 s, à empreintes de pixels inchangées. Ce sont deux essais supplémentaires, sans isolation du coût réseau. Aucun essai à chaud sous 5 s et aucun export navigateur sous 4 s sur cette série. Ces cibles restent ouvertes.

**Résultats face au bureau.** Les relevés Tk du [plan 06](validation-plan-06.md) permettent de contrôler 96 + 14 et 83 + 4 lignes. Noms, ordre des lignes, quantités, identifiants sélectionnés et originaux concordent. Les relevés ont été faits à des instants distincts. L’ordre complet des options n’est pas certifié. Sur les dernières passes, Mountain et Brainstorm ont les mêmes identifiants dans un ordre différent. Sur les trois terrains de base concernés par les absences, un rejeu indépendant de 51 réponses Gatherer donne les mêmes ensembles aux deux moteurs, en FR puis EN : Île 375 + 591, Marais 371 + 603, Forêt 375 + 610. Les quatre identifiants absents des mesures récentes n’apparaissent dans aucune de ces réponses.

**Corrections.** Les réimpressions d’un jeton ayant le même Oracle sont regroupées avant l’indexation des reprises. Le programme conserve le maximum des quantités, le tirage source quand sa langue gagne, et les producteurs lors de la résolution. Un jeton sans identifiant ne partage pas automatiquement ses producteurs avec un autre. Les trois Elemental distincts d’Archidekt 2 restent séparés. Les deux Treasure de chaque Moxfield sont ramenés à un. Sur EDHREC 2, les doublons Soldier et Treasure passent de 11 à 7 lignes de jetons. Une Aventure Gatherer comme Mosswood Dreadknight occupe un emplacement. Les vraies doubles faces conservent leurs deux positions.

### 2 et 3 · Personnaliser puis corriger la qualité

Le [scénario de la sixième Île](../frontend/tests/preparation.spec.ts) change uniquement la dernière copie, annule sans écriture, applique, puis rouvre le dialogue. Le [contrôle d’impression](../frontend/tests/print.spec.ts) utilise deux copies aux images reçues à l’envers. Seul le verso de la seconde à 160 DPI est signalé, le recto à 300 DPI reste hors de l’alerte. L’accès direct ouvre cette copie. L’export vérifie l’indice de la face et refuse une sélection sans original. Un verso isolé sans recto est refusé à l’import, même dans une édition inactive. Le parcours de correction complet avec vraie mesure des deux variantes chez le fournisseur reste à rejouer.

### 4 · Incident et récupération

Les [tests de reprise](../tests/test_plan07_parity.py) couvrent choix par copie, carte initialement indisponible, quantité modifiée, jeton traduit sans identifiant et ajout interrompu. Le serveur rejoue la source d’une préparation Windows dans un état séparé et réapplique les choix si chaque correspondance est unique. Une ambiguïté bloque la restauration. Les tests web de points de reprise et d’annulation passent. Il reste à provoquer une fermeture brutale à chaque étape des deux applications et à enchaîner l’annulation du PDF dans le même parcours.

### 5 · Transférer et réimprimer

Le module du tag écrit et relit un JSON v1 et ses originaux. Le navigateur importe le ZIP, nettoie un fichier jetable du cache de test, ouvre le deck, contrôle le nom suggéré, sauvegarde puis télécharge le ZIP web et exporte. Un second processus repart avec une bibliothèque et un cache vides. Les deux ZIP restent inchangés. Chaque export donne un commandant, cinq Îles A, une Île B, trois versos de jeton, puis les dos personnalisés en miroir sur les feuilles correspondantes. Les quatre pages par export correspondent au rendu prévu à 300 DPI. Le test a aussi permis de couvrir les rôles Moxfield au pluriel dans le JSON. Il ne simule pas un autre système d’exploitation.

## Impression et fluidité

Le [contrôle du téléchargement](../tools/benchmark_live.py) inspecte les pages A4, dimensions en pixels et positions à 0,001 point près. Les cartes mesurent 180 × 252 points (63,5 × 88,9 mm), avec 1,44 point (0,508 mm) entre les cases. L’inspection compare les images du PDF aux originaux du travail. Le parcours séparé avec l’exécutable compare les rendus à choix identiques pour 1, 8, 9, 10 et 19 cartes, avec et sans dos personnalisé. Les [références synthétiques](../tests/test_desktop_pdf_parity.py) couvrent aussi les repères et le décalage entre les deux feuilles. Aucun tirage papier n’a été réalisé.

Défilement Chromium, données synthétiques, virtualisation activée. Une mesure par configuration, en ms entre images. Le [test](../frontend/tests/scrollperf.spec.ts) exécute aussi les variantes sans virtualisation. Aucun retour arrière relevé. Le maximum à 100 cartes reste perceptible. Une deuxième série indépendante avec de vraies miniatures est documentée dans le plan 06.

| Cartes | Grille p50 / p95 / max | Liste p50 / p95 / max |
| --- | --- | --- |
| 25 | 16,7 / 16,8 / 16,8 | 16,7 / 16,8 / 16,8 |
| 100 | 16,7 / 16,8 / 83,4 | 16,7 / 16,8 / 83,3 |
| 250 | 16,7 / 33,3 / 50,1 | 16,7 / 33,3 / 50,0 |

## Reproduire les vérifications

Suivre les [commandes du plan 07](../plans/07-validation-parite-python-web.md) pour les suites de base. Depuis la racine web, avec les dépendances verrouillées et Chromium installé, utiliser un dossier de sources Windows de confiance extrait au tag v1.5.6. Les deux dernières commandes contactent les fournisseurs. Les rapports locaux de navigateur restent sous `.cache/plan07`. Les documents temporaires sont isolés du cache utilisateur.

```powershell
pnpm --dir frontend build
$env:BENCH_SCROLL = "1"
pnpm --dir frontend exec playwright test --workers 1
uv run python -m tools.compare_release_pdf "C:\chemin\Phyrexian-Duplicator-v1.5.6-windows.exe"
uv run python -m tools.browser_migration --desktop .cache/plan07/win156
uv run python -m tools.compare_imports --live .cache/plan07/win156
1..6 | ForEach-Object { uv run python -m tools.browser_parity --live $_ }
```

## Registre A à K

Les 49 groupes du [plan 07](../plans/07-validation-parite-python-web.md) sont inventoriés. Les liens par domaine indiquent les modules exécutés. Pour chaque ligne le verdict porte sur l’ensemble de la capacité. **21 équivalences à valider**, 9 différences, 1 absence, 3 blocages de validation et 15 groupes non testés en totalité. Aucune équivalence n’est comptée comme acceptée sans validation par le propriétaire. Les taux de couverture et de parité stricte restent indéterminés tant que l’inventaire par geste et les comparaisons bilatérales ne sont pas complets.

| Cas isolé | Windows | Web | Verdict et preuve |
| --- | --- | --- | --- |
| B03a · 9 liens | 9 listes de référence | 9 listes identiques après normalisation des rôles | Identique sur les quatre champs, parcours 1 |
| D02a · choix des jetons | 14 et 4 lignes | 14 et 4 mêmes choix | Identique sur les deux Moxfield, parcours 1 |
| E03a · 6e copie | Choix individuel | LTR sur la 6e uniquement | Équivalence à valider sur la même entrée Windows |
| E03b · annulation | Aucune écriture attendue | Pas de PUT, 6 M10 à la réouverture | Test web passé, comparaison directe à faire |
| E03c · persistance | 5 A et 1 B enregistrées | 5 A et 1 B après transfert | Identique sur les emplacements du parcours 5 |
| H02a · alerte | Qualité par carte | Accès au mauvais DPI par copie et face | Différent, parcours 3 |
| I05a · dos et verso | Fichiers locaux copiés | Deux exports conformes après nettoyage | Identique sur les pixels attendus, parcours 5 |
| J02a · 5 tailles et 2 modes | 24 pages | 24 pages | Identique à 72 et 300 DPI |
| J04a · papier | Aucune mesure | Aucune mesure | Bloqué, imprimante et contrôle physique requis |

### A · Démarrage et environnement

Windows · [windows_shell](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_windows_shell.py), [data_dir_override](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_data_dir_override.py), [dialog_placement](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_dialog_placement.py)

API et traitement · [windows_installers](../tests/test_windows_installers.py), [contracts](../tests/test_contracts.py)

Chromium · [foundation](../frontend/tests/foundation.spec.ts), [accessibility_extra](../frontend/tests/accessibility_extra.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| A01 | Installer puis démarrer sur Windows 10 et 11 vierges, relancer sans réinstallation et tester chemin avec espaces, droits limités, outil manquant et port occupé. Vérifier navigateur, santé du service, journal et arrêt. | Bloqué | Lancement du binaire testé en ligne de commande. Les tests de scripts web passent. Il manque les installations complètes sur systèmes vierges. |
| A02 | Contrôler le lancement depuis les sources et l’exécutable, l’icône, le thème initial, les palettes classique/Phyrexian, le mode clair/sombre et la mémorisation effective. Tester la lisibilité à 200 %. | Différent | Web clair/sombre et vérification à 200 %. La personnalisation Windows, notamment la palette classique et l’icône, n’est pas reproduite à l’identique. |
| A03 | Déplacer l’application sur le second écran. Ouvrir édition, reprise, qualité et confirmations. Contrôler le focus, le retour au point de départ, la fermeture et la visibilité des boutons. | Non testé en totalité | Les dialogues web restent dans l’onglet. Contrôle du clavier sur le dialogue d’édition, sans second moniteur physique. |
| A04 | Recenser les usages de prototype.py, y compris sans PDF, langues, jetons, sélection existante, chemins, calibration, dos et duplex. Pour chacun, identifier le parcours web ou l’API correspondante et signaler les usages sans équivalent. | Absent | Des API locales couvrent les préparations et exports. Aucune commande web compatible avec tous les arguments de prototype.py. |

### B · Saisie et import

Windows · [input_parsing](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_input_parsing.py), [public_deck_import](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_public_deck_import.py)

API et traitement · [deck_imports](../tests/test_deck_imports.py), [preparation_api](../tests/test_preparation_api.py)

Chromium · [preparation](../frontend/tests/preparation.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| B01 | Rejouer J1 au collage et par fichier. Comparer quantités implicites, 1x, doublons, noms complexes, cartes doubles, codes avec ou sans numéro, foil, catégories, étiquettes et commandants explicites. | Non testé en totalité | Tests des deux analyseurs séparément. Reste à comparer la même liste J1 via le sélecteur de fichier et le presse-papiers des deux interfaces. |
| B02 | Essayer deux cartes sur une ligne, une quantité invalide, une ligne vide, plusieurs URL ou une URL accompagnée de texte. Comparer les erreurs, le numéro de ligne, le maintien de la saisie et l’absence de lancement intempestif. | Non testé en totalité | Validation de saisie par les suites respectives. Pas de comparaison systématique des messages ni du maintien du focus. |
| B03 | Importer J2 et comparer les lignes à la source. Vérifier partenaires, exclusion des réserves et de Considering selon le format, commandant unique dans War Games et jetons explicites. Comparer lien et liste lorsque les informations de rôle sont identiques. | Équivalence à valider | Rejeu de neuf réponses de deck, dont deux avec renvoi. Ordre, noms, rôles et quantités concordent après normalisation des pluriels. Comparaison liste/lien encore partielle. |
| B04 | Simuler lien privé, fournisseur absent, redirection refusée, délai dépassé et réponse invalide. Conserver le deck déjà ouvert et permettre une nouvelle tentative. | Non testé en totalité | Tests de fournisseurs en échec côté service. Reprise avec deck précédent à vérifier pour chaque erreur par les deux écrans. |

### C · Catalogues et originaux

Windows · [alternate_names](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_alternate_names.py), [exhaustive_editions](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_exhaustive_editions.py), [gatherer_catalog](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_gatherer_catalog.py), [scryfall_behaviors](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_scryfall_behaviors.py), [placeholder_images](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_placeholder_images.py), [image_cache](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_image_cache.py), [image_parallel](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_image_parallel.py), [metadata_parallel](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_metadata_parallel.py), [image_fingerprints](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_image_fingerprints.py)

API et traitement · [providers](../tests/test_providers.py), [preparation_fallback](../tests/test_preparation_fallback.py), [preparation_parallel](../tests/test_preparation_parallel.py), [image_cache](../tests/test_image_cache.py), [exif_orientation](../tests/test_exif_orientation.py), [performance_equivalence](../tests/test_performance_equivalence.py)

Chromium · [incremental](../frontend/tests/incremental.spec.ts), [gallery](../frontend/tests/gallery.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| C01 | Rechercher J3 en FR, EN et FR+EN, sources disponibles séparément puis ensemble. Comparer toutes les pages et le choix initial, y compris français de résolution inférieure, repli annoncé et cas sans résultat. | Équivalence à valider | Rejeu Gatherer FR/EN sur trois terrains et comparaison des Moxfield. Les catalogues complets n’ont pas tous été capturés au même instant. |
| C02 | Tester alias uniquement après recherche infructueuse, homonymes, Secret Lair, numéro atypique, cartes promotionnelles et bandeau Localized Image Not Available. Vérifier la bonne identité, les langues de repli et les propositions supplémentaires. | Non testé en totalité | Tests ciblés de repli dans les deux dépôts. Refaire le lot J3 complet avec alias, bandeaux et variantes sur les mêmes réponses. |
| C03 | Vérifier PNG puis formats de repli Scryfall et image principale Gatherer. Aucun aperçu ne doit devenir l’original. Si le meilleur fichier échoue, vérifier mesure, avertissement et choix explicite de l’alternative. | Équivalence à valider | Six PDF contrôlés contre les originaux. Les deux Moxfield ont les mêmes fichiers choisis que Windows. Les pannes de chaque format restent à comparer. |
| C04 | Rejouer téléchargement interrompu, reprise Range, fichier tronqué, JPEG invalide, image unie bleue et cache altéré. Vérifier la nouvelle tentative, la vignette 404, l’invalidation et l’absence de contamination entre cartes. | Non testé en totalité | Tests de cache, EXIF et images invalides exécutés séparément. Pas de rejeu exhaustif du même flux interrompu dans les deux interfaces. |
| C05 | Comparer résultats séquentiels et parallèles, cache vide puis chaud. Injecter 429, 503, pagination incomplète et réponses tardives. Vérifier limitation partagée, avertissements, absence de doublons et de téléchargement inutile. | Équivalence à valider | Les six paires à froid et à chaud concordent. Vérifications séquentielles et parallèles du plan 06. Les catalogues changent entre deux dates. |

### D · Jetons, aides et marqueurs

Windows · [accessory_tokens](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_accessory_tokens.py), [scryfall_token_filter](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_scryfall_token_filter.py)

API et traitement · [preparation_tokens](../tests/test_preparation_tokens.py), [providers](../tests/test_providers.py)

Chromium · [preparation](../frontend/tests/preparation.spec.ts), [deckview](../frontend/tests/deckview.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| D01 | Préparer J4 avec et sans recherche automatique. Conserver les lignes de jetons explicites. Vérifier les cartes liées aux deux faces et les aides sans relation directe, y compris expérience, énergie, bénédiction de la cité et monarque. | Non testé en totalité | Les tests de relations et de marqueurs passent. Le lot complet avec recherche activée puis désactivée sur les deux applications reste ouvert. |
| D02 | Comparer producteurs, variantes, quantités, illustrations, langue, droits de repli et choix par défaut. Distinguer les homonymes et les noms approchants. Examiner Treasure sur les deux Moxfield. | Équivalence à valider | Treasure fusionné par Oracle et association des producteurs conservée. Trois Elemental distincts dans Archidekt 2. Contrôle des choix par défaut sur les deux Moxfield. |
| D03 | Ajouter manuellement un jeton, changer ses quantités et ses éditions par exemplaire, retirer et réintroduire. Compter les emplacements du PDF et contrôler la reprise. | Non testé en totalité | Quantités, choix et reprise testés par couches. Le transfert réimprime trois versos de jeton. L’ajout manuel suivi du retrait et de la restauration n’a pas été entièrement rejoué. |

### E · Édition par exemplaire

Windows · [edition_dialog_behavior](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_edition_dialog_behavior.py), [edition_dialog_state](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_edition_dialog_state.py), [edition_dialog_two_panes](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_edition_dialog_two_panes.py), [edition_gallery_rules](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_edition_gallery_rules.py), [edition_previews](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_edition_previews.py)

API et traitement · [entry_editing](../tests/test_entry_editing.py), [preparation_fallback](../tests/test_preparation_fallback.py)

Chromium · [edition](../frontend/tests/edition.spec.ts), [gallery](../frontend/tests/gallery.spec.ts), [incremental](../frontend/tests/incremental.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| E01 | Ouvrir une carte seule, six copies, puis un jeton. Contrôler taille mémorisée, redimensionnement, liste des copies, numéro, extension et DPI complets, aperçu grand format et survol temporaire réversible. | Différent | Le dialogue web s’adapte à la fenêtre du navigateur. La taille d’une fenêtre Tk distincte n’est pas un réglage web. |
| E02 | Tester galerie longue, chargement des DPI en arrière-plan, ancrage du défilement, survol, clic, flèches, clavier, Début/Fin, pages, Entrée et Échap. Aucune édition étrangère lors du recyclage. | Équivalence à valider | Galerie de 2 100 éditions, navigation clavier et aperçu testés. Le web pagine par groupes de 30. Vérification du maintien du défilement côté bureau séparée. |
| E03 | Changer l’extension de la sixième Île uniquement. Vérifier les cinq autres, annuler puis appliquer, changer de vue et rouvrir. Refaire le test sur une carte unique et un jeton. | Équivalence à valider | La sixième Île seule passe de M10 à LTR, après une annulation sans écriture. Cinq M10 et un LTR à la réouverture. Transfert de six choix testé séparément. |
| E04 | Comparer langues, extension, Full art, Foil et filtre DPI dans la fenêtre et en préparation. Tester aléatoire ciblé et global, zéro, un ou plusieurs résultats. Le domaine de sélection respecte les filtres. | Différent | Les filtres et les deux tirages aléatoires sont testés. Les DPI en attente restent dans les résultats web, contrairement à une mesure préalable. |
| E05 | Choisir les deux faces puis chacune seule. Vérifier les sélections communes du bureau et les choix individuels supplémentaires du web, y compris après changement de quantité ou d’édition. | Différent | Le web autorise un mode de face par copie. La sauvegarde Windows applique le mode de la ligne. Test avec verso seul et réception inversée. |
| E06 | Tester précédent, suivant, Ctrl+Entrée, retrait depuis le dialogue et dernière carte visible. Sauter les cartes non imprimables. Appliquer avant le passage à l’impression. En cas d’échec, conserver le dialogue et les choix. | Équivalence à valider | Enchaînement, Entrée, annulation, erreur et accès à l’impression testés dans les scénarios de préparation. Couverture des raccourcis à compléter. |

### F · Préparation, progression et navigation

Windows · [gui_behaviors](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_gui_behaviors.py), [preparation_header](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_preparation_header.py), [processing_feedback](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_processing_feedback.py), [list_view](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_list_view.py), [preview_filters](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_preview_filters.py), [mana_cost](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_mana_cost.py)

API et traitement · [jobs](../tests/test_jobs.py), [preparation_api](../tests/test_preparation_api.py)

Chromium · [preparation](../frontend/tests/preparation.spec.ts), [deckview](../frontend/tests/deckview.spec.ts), [mana](../frontend/tests/mana.spec.ts), [foundation](../frontend/tests/foundation.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| F01 | Vérifier options initiales, résumé, repli des paramètres, accès au journal et choix de langues pour la préparation suivante. Modifier les réglages sans effacer le deck chargé. | Équivalence à valider | Options, repli et journal de progression disponibles. Le journal reste dans la page, au lieu de constituer un onglet Windows. |
| F02 | Comparer noms immédiats, images progressives, étapes, totaux cartes et jetons, durée finale, erreurs, notifications visuelles et son en fin de préparation et de PDF. Tester son bloqué par le navigateur. | Différent | Mesures du navigateur et du serveur séparées. Son web synthétisé. Compactage vérifié pendant le chargement, sans défilement forcé. |
| F03 | Comparer sections non vides et ordre, commandants, types FR/EN multiples, priorité créature/planeswalker, clan, autres types et tokens. Contrôler exemplaires, cartes distinctes, avec et sans jetons et introuvables. | Non testé en totalité | Tests du classement et comptages, plus vérification des 100 cartes par lien. Liste complète des types rares non rejouée côte à côte. |
| F04 | Passer de la grille initiale à six colonnes aux options 3 à 8 quand elles tiennent, puis à la liste. Vérifier titres fixes, noms longs, édition, symboles de mana, zoom sur image ou texte, copie du nom et collage externe. | Non testé en totalité | Colonnes conditionnelles, liste, mana et virtualisation exercés. Copie depuis un navigateur externe et retours de focus à rejouer. |
| F05 | Combiner recherche FR/EN, accents, sélection de types, tout afficher/masquer, fermeture des filtres et retour de dialogue. Le filtrage visuel conserve les cartes à imprimer et la position. | Équivalence à valider | La sortie de la vue qualité restaure la recherche dans Chromium. Vérifier la combinaison de tous les filtres à différentes positions. |
| F06 | Vérifier filtres langue sans case, extension et langue sans doublon, union Full art/Foil, seuil de 200 DPI et repli. Distinguer filtrage et application globale de l’extension aux cartes compatibles. Vérifier flèches d’édition et stabilité des images. | Équivalence à valider | Application globale annulable et changement local par les flèches testés. Ne pas confondre filtre visuel et écriture sur les exemplaires. |

### G · Modification et personnalisation

Windows · [add_to_prepared_deck](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_add_to_prepared_deck.py), [custom_card_form](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_custom_card_form.py), [print_removal](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_print_removal.py)

API et traitement · [deck_extension](../tests/test_deck_extension.py), [entry_editing](../tests/test_entry_editing.py)

Chromium · [deckview](../frontend/tests/deckview.spec.ts), [edition](../frontend/tests/edition.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| G01 | Ajouter une ligne ou plusieurs cartes à un deck déjà préparé. Tester doublons, jetons, annulation et erreur partielle sans altérer les choix précédents. | Équivalence à valider | Ajout et reprise testés par les services. Le cas append du test de migration conserve le deck d’origine et ses deux choix. |
| G02 | Utiliser +, −, saisie, zéro et retrait partiel ou complet. Annuler puis confirmer. Comparer copies survivantes, réintégration, dernier exemplaire et comportement du deck vide. | Différent | Le web demande confirmation à zéro et fournit une liste des retraits. Le bouton moins du bureau descend jusqu’à zéro. |
| G03 | Créer et annuler une carte personnalisée. Vérifier nom, type imposé, quantité, image obligatoire, conseils de dimensions et validation des fichiers. | Non testé en totalité | Formulaire Windows et ajout web testés séparément. Il reste à comparer toutes les validations et l’annulation par les écrans. |
| G04 | Ajouter une édition personnelle à une carte existante. Tester J5, changement d’avis, application et suivant, fermeture, redémarrage, orientation et pixels au PDF. | Équivalence à valider | Édition personnalisée sans édition initiale testée. Les originaux et le dos du ZIP sont préservés après transfert. Rejouer chaque orientation avec le bouton Suivant. |

### H · Qualité et correction avant impression

Windows · [progressive_quality](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_progressive_quality.py), [preview_filters](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_preview_filters.py)

API et traitement · [export_api](../tests/test_export_api.py), [entry_editing](../tests/test_entry_editing.py), [pdf_export](../tests/test_pdf_export.py)

Chromium · [edition](../frontend/tests/edition.spec.ts), [print](../frontend/tests/print.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| H01 | Rejouer les seuils de J6. Comparer avant arrondi le minimum des seules faces imprimées. Distinguer mesure en attente, faible résolution, original absent et visuel inutilisable. | Non testé en totalité | Le seuil est appliqué aux faces imprimées. Les tests couvrent notamment l’ordre inversé et le verso isolé. Comparaison exhaustive des valeurs limites à terminer. |
| H02 | Identifier carte, copie et face en cause. Ouvrir une alerte puis toutes les alertes, passer à l’impression, revenir et vérifier filtres et sortie de la vue qualité. Masquer l’action quand il ne reste rien à corriger. | Équivalence à valider | L’alerte 160 DPI de l’exemplaire 2 désigne la face 2 et ouvre le bon choix. La copie de 300 DPI reste hors de l’alerte. |
| H03 | Rechercher la meilleure variante française, à défaut anglaise, et tester un catalogue partiellement mesuré. Comparer gain annoncé et choix réellement appliqué. Ne modifier aucun exemplaire sans action. | Différent | Le web propose les variantes mesurées par lots de 48 et cible les copies faibles. Le bureau applique son remplacement à la sélection. |
| H04 | Refuser puis confirmer le risque de basse résolution. Vérifier le blocage d’un original manquant et l’absence de case blanche ou de remplacement par une vignette. | Équivalence à valider | Confirmation et garde sur face manquante vérifiées. Le parcours de refus suivi d’une correction et d’un nouvel export doit encore être comparé sur les deux interfaces. |

### I · Sauvegarde, reprise, bibliothèque et cache

Windows · [deck_session](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_deck_session.py), [saved_decks](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_saved_decks.py), [cache_cleanup](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_cache_cleanup.py)

API et traitement · [auto_checkpoint](../tests/test_auto_checkpoint.py), [checkpoint_api](../tests/test_checkpoint_api.py), [preparation_checkpoint](../tests/test_preparation_checkpoint.py), [extension_checkpoint](../tests/test_extension_checkpoint.py), [finished_drafts](../tests/test_finished_drafts.py), [library_api](../tests/test_library_api.py), [deck_storage](../tests/test_deck_storage.py), [desktop_import](../tests/test_desktop_import.py), [storage_malformed](../tests/test_storage_malformed.py)

Chromium · [library](../frontend/tests/library.spec.ts), [incremental](../frontend/tests/incremental.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| I01 | Enregistrer manuellement avec un ou plusieurs commandants puis sans commandant. Vérifier nom suggéré, nom libre, couverture par défaut, sélection et annulation. Contrôler chemin, collisions et réouverture. | Équivalence à valider | Nom et couverture du commandant, sélection requise en son absence. Le web sauvegarde dans la bibliothèque du serveur et propose un ZIP. |
| I02 | Comparer bibliothèque en grille et liste, identité couleur de toutes les cartes actives, couvertures, recherche, titres longs, progression, fichier illisible et actualisation après modification. Mesurer une bibliothèque volumineuse. | Non testé en totalité | Couleurs issues des métadonnées ou des symboles et faces Gatherer. Tests des cartes retirées, jetons et identité inconnue. Mesure d’une grande bibliothèque encore à faire. |
| I03 | Interrompre à l’import, aux métadonnées, aux images, aux jetons et pendant un ajout. Tester arrêt, fermeture normale, fermeture d’onglet, arrêt brutal du serveur et reprise. Sauvegarder dès que proposé et comparer au parcours continu. | Équivalence à valider | Rejeu des interruptions par les API. Quantités sans image, choix partiels, jetons localisés et ajout testés. L’arrêt brutal à chaque étape n’a pas été reproduit. |
| I04 | Modifier une copie puis fermer après confirmation de sauvegarde. Relancer les processus. Tester reprendre, commencer un nouveau deck et restauration du dernier état cohérent si l’écriture suivante échoue. | Non testé en totalité | Tests du dernier brouillon cohérent et des points de reprise. La migration redémarre le processus, sans simuler tous les scénarios de fermeture. |
| I05 | Importer JSON v1 et dossier d’images associés via ZIP, puis transférer un ZIP web sur une autre installation. Vérifier choix, personnalisations, faces, dos, réglages, limites, disque plein, archive invalide et originaux manquants. | Équivalence à valider | Sauvegarde écrite et relue avec le module Windows, puis transfert entre deux processus sans cache partagé. Restent un vrai second poste et la panne de disque pendant ce parcours. |
| I06 | Nettoyer uniquement le cache isolé. Comparer taille annoncée, contenus effacés, conservation des sauvegardes, personnalisations, PDF et dos, puis récupération des visuels et nouvel export. | Équivalence à valider | Affichage de la taille et confirmation avant suppression. Nettoyage réel du répertoire d’essai, deux exports réussis et archives intactes. |

### J · PDF et impression

Windows · [pdf_output](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_pdf_output.py), [pdf_quality](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_pdf_quality.py), [pdf_duplex](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_pdf_duplex.py), [gui_duplex](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_gui_duplex.py), [export_stop](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_export_stop.py), [end_to_end](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_end_to_end.py)

API et traitement · [desktop_pdf_parity](../tests/test_desktop_pdf_parity.py), [pdf_export](../tests/test_pdf_export.py), [export_api](../tests/test_export_api.py), [end_to_end_deck](../tests/test_end_to_end_deck.py)

Chromium · [print](../frontend/tests/print.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| J01 | Depuis un deck neuf et un deck repris, lancer en un clic. Vérifier nom du commandant, nom personnalisé, caractères interdits, collision, destination, progression, journal, arrêt, nouvelle tentative, téléchargement et ouverture. | Différent | Le navigateur propose le téléchargement. Destination, ouverture et traitement des collisions dépendent du navigateur. Un clic de génération testé sur les six liens. |
| J02 | Contrôler J6 en A4 avec 3 × 3 emplacements. Vérifier ordre des copies et faces, repères, marges, espacement et dernières pages. Vérifier qu’aucun filtre d’écran ne modifie la sortie. | Équivalence à valider | 24 pages du binaire comparées au moteur web et 660 emplacements de PDF téléchargés vérifiés. Le filtrage écran n’a pas été croisé avec chaque pagination. |
| J03 | Activer puis désactiver le duplex. Dos Magic par défaut, choix visuellement signalé, annulation du choix de fichier et dos personnalisé sur toutes les cartes. Tester face 2 imprimée et dos d’impression comme deux décisions distinctes. | Équivalence à valider | Dos personnalisé en miroir, choix officiel et contrôles de formulaire. Le jeu de transfert distingue le verso d’un jeton du dos imprimé sur la feuille. |
| J04 | Inspecter les objets PDF, comparer pixels, rendu, transparence, EXIF et JPEG. Vérifier les colonnes miroir, les cases vides et le tirage sur papier selon la procédure ci-dessous. | Bloqué | Comparaisons numériques et tests de pixels passés. Pas d’imprimante et de mesure physique attestées. |

### K · Fluidité et accessibilité

Windows · [preview_performance](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_preview_performance.py), [perf_trace](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_perf_trace.py), [benchmarks_smoke](https://github.com/Nokmatt/Phyrexian-Duplicator/blob/v1.5.6/tests/test_benchmarks_smoke.py)

API et traitement · [performance_equivalence](../tests/test_performance_equivalence.py), [preparation_parallel](../tests/test_preparation_parallel.py)

Chromium · [scrollperf](../frontend/tests/scrollperf.spec.ts), [accessibility_extra](../frontend/tests/accessibility_extra.spec.ts), [foundation](../frontend/tests/foundation.spec.ts)

| ID | Action à comparer | Verdict du groupe | Résultat et réserve |
| --- | --- | --- | --- |
| K01 | Rejouer J2 et J6 à froid et à chaud. Chronométrer la première image peinte, la fin de préparation utilisable, la recherche, la galerie, l’enregistrement, la bibliothèque et l’export. | Différent | Six préparations à froid sous 120 s. Objectifs à chaud, premier visuel et export à atteindre. Séries de trois chronométrages incomplètes. |
| K02 | Mesurer défilement, mémoire, volume transféré et stabilité des choix avec de vraies images. Rejouer les changements rapides, le redimensionnement et la navigation sur cartes hors écran. | Non testé en totalité | Deux vues × trois tailles × deux modes de virtualisation. Pas de saut arrière observé. Volumes réseau et répétitions sur corpus réel à compléter. |
| K03 | Parcourir tout au clavier et au lecteur d’écran, en thèmes clair et sombre, à 200 %, en fenêtre étroite et sur mobile tactile. Vérifier focus, aides, annonces de progression, erreurs et alternative au survol. | Bloqué | Contrôles axe, clavier, zoom CSS, thèmes et tactile simulé. Pas de parcours humain au lecteur d’écran ni de téléphone physique. |
