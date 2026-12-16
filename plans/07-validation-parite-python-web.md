# Plan 07 — Vérifier la parité fonctionnelle entre Windows et le Web

**Statut au 16 décembre 2026 — validation partielle.** Voir le [registre d’exécution](../docs/validation-plan-07.md). **Périmètre initial.** Référence utilisateur [Phyrexian Duplicator Windows v1.5.6](https://github.com/Nokmatt/Phyrexian-Duplicator/releases/tag/v1.5.6), commit `faa00fee06eacee7ddc82bedbb01c5ed51842dfc`. Cible initiale web locale sur Windows, branche `perf/plan-06-preparation` basée sur `8431188`, changements du plan 06 inclus. Les écarts ci-dessous décrivent le point de départ. Le registre distingue les corrections vérifiées et les contrôles restant à réaliser.

**Question de validation.** Une personne qui sait préparer, modifier, sauvegarder et imprimer un deck avec la version Windows peut-elle reproduire chaque opération dans le navigateur, retrouver ses choix après fermeture et obtenir les mêmes cartes imprimées, dans le même ordre et avec la même qualité ?

## 1. Définir ce qui comptera pour 100 %

1. **Figer les deux versions.** Utiliser le tag Windows pour les sources et l’exécutable publié pour les gestes utilisateur. Isoler la copie de référence des modifications locales, notamment de `tests/test_list_view.py`. Côté web, consigner le SHA testé et l’empreinte des fichiers modifiés et non suivis si la copie n’est pas encore commitée. Noter OS, navigateurs, versions, dépendances verrouillées et matériel. Refaire le contrôle final depuis une copie propre de la révision livrable.
2. **Inventorier dans les deux sens.** Partir des 19 domaines de la [matrice actuelle](../docs/parite-desktop.md). Pour chaque écran, menu, dialogue, bouton conditionnel, raccourci, option de lancement, état d’erreur et action après reprise de Windows, relever le point d’entrée et son résultat observable. Recouper avec `gui.py`, `edition_gallery.py`, `gatherer.py`, `prototype.py`, `src/app/`, le README et les 43 modules de tests au tag. Repasser chaque module et chaque commande publique en sens inverse pour détecter les oublis. Inclure les fonctions sans test. Documenter les tests purement techniques séparément.
3. **Créer le registre d’exécution** dans `docs/validation-plan-07.md`. Décomposer les contrôles ci-dessous en une ligne par capacité et par scénario distinct. Par exemple, E03a = changer l’extension de l’exemplaire 6, E03b = annuler, E03c = rouvrir après sauvegarde. Relier chaque action Windows à ses lignes web. Geler cet inventaire avant de calculer des pourcentages. Toute nouvelle capacité découverte entre ensuite dans le dénominateur, y compris si son équivalent web manque.
4. **Distinguer couverture et réussite.** Couverture = scénarios effectivement exécutés des deux côtés / scénarios prévus. Parité stricte = capacités dont tous les scénarios concordent / capacités inventoriées. Publier séparément les équivalences validées par le propriétaire, les différences de résultat, les absences, les blocages et le non testé. Une différence approuvée ne devient pas une identité stricte. Ne jamais exclure discrètement une fonction Windows ou compter un test ignoré comme réussi.

| ID | Action, préconditions, données | Référence Windows et résultat constaté | Web et résultat constaté | Verdict | Preuve datée, révisions et test | Écart, décision ou correctif |
| --- | --- | --- | --- | --- | --- | --- |
| E03a | 6 Îles, modifier uniquement la sixième | À capturer | À capturer | Non testé | À joindre | — |

**Verdicts à utiliser** — identique, équivalence à valider, équivalence acceptée, différent, absent, bloqué, non testé. Une présentation différente peut rendre le même service. En revanche, la perte d’une édition, d’une face, d’une quantité, d’une association de jeton ou d’un original bloque la validation. En cas de défaut dans la référence elle-même, conserver la preuve, définir le comportement souhaité et consigner la décision avant de modifier la règle.

## 2. Commencer par les écarts qui peuvent changer une impression

| Priorité | Point de départ vérifié dans le dépôt | Premier essai et résultat exigé |
| --- | --- | --- |
| P0 | [Plan 06](../docs/validation-plan-06.md), une ligne Treasure en plus sur chacun des deux Moxfield, choix différents pour certains jetons | Comparer les identités Oracle, relations, variantes et quantités, puis les choix et les emplacements du PDF. Expliquer chaque divergence avant toute fusion de lignes. Deux jetons du même nom peuvent être distincts. |
| P0 | `PrintPanel.tsx` découpe le tableau par position, `deckModel.ts` tient compte de `face_index` | Livrer les images dans l’ordre inverse, puis omettre la face non choisie. Préparation, dialogue, avertissement et PDF doivent désigner le même exemplaire et la même face. Une face choisie manquante doit bloquer l’export. |
| P0 | Deux ressources Gatherer identiques pour Mosswood Dreadknight dans le premier EDHREC | Distinguer une aventure imprimée sur une seule carte d’un vrai recto verso. Comparer les emplacements Windows et Web, la structure des données et les empreintes des fichiers. Ne jamais dédupliquer sur le seul nom ou le seul hash. |
| P0 | [Compatibilité des sauvegardes](../README.md), reprises desktop interrompues et personnalisations multifaces non prises en charge | Charger un exemplaire de chaque format. Mesurer ce qui est repris ou refusé. Un refus explicite protège le fichier, mais la fonctionnalité reste manquante. |
| P1 | [Écarts de préparation](../docs/validation-plan-03.md), retrait à zéro, DPI en attente, portée d’une recommandation, nettoyage du cache | Rejouer chaque différence documentée et trancher individuellement. Inclure retour à la vue normale, filtres et conservation des choix. |
| P1 | Lancement, sons, emplacement des fichiers, fenêtres Windows et ligne de commande | Vérifier les actions équivalentes disponibles dans le navigateur et les limitations imposées par celui-ci. Obtenir une décision pour chaque absence. |

## 3. Construire une comparaison reproductible

### Trois niveaux complémentaires

- **Même entrée, mêmes réponses.** Capturer une fois les réponses utiles des fournisseurs avec leur pagination et les originaux autorisés dans un espace temporaire privé. Rejouer les mêmes réponses dans les deux moteurs, en interdisant les appels non prévus. Introduire délais, ordre de retour différent et pannes reproductibles. Conserver de petites données de test redistribuables et des empreintes, sans image de deck personnelle, cookie, secret ou chemin utilisateur.
- **Deux parcours utilisateur réels.** Piloter la version de bureau dans son environnement isolé et le navigateur via Playwright. Les 11 fichiers de scénarios Chromium actuels utilisent des interceptions de requêtes. Les conserver pour les cas ciblés. Ajouter une suite distincte qui démarre le vrai service FastAPI et Vite, sans interception de `/api`, avec répertoires isolés. Seuls les fournisseurs externes sont simulés pour la passe reproductible. Vérifier les requêtes servies, le redémarrage du processus, les fichiers et le PDF effectivement téléchargé.
- **Réseau et matériel réels.** Refaire les parcours sur liens publics, en série, avec des caches applicatifs séparés. Dater les réponses et isoler les changements de catalogue des régressions. Compléter sous Windows avec l’exécutable, un navigateur réel, un PC vierge et l’impression papier. Une restriction réseau ou l’absence de matériel donne un verdict bloqué.

### Jeux de données à conserver

| Jeu | Contenu et usage |
| --- | --- |
| J1 · Import | Fichier UTF-8 et texte avec ou sans quantité, accents, apostrophes, tirets, `//Commander`, `commander: "…"`, deux commandants, suffixes Archidekt, Maybeboard, erreur de ligne et URL polluée. |
| J2 · Réseau | Les [six liens du plan 06](../tools/benchmark_live.py) dans le même ordre, deux Moxfield, deux EDHREC et deux Archidekt. Ajouter [War Games](https://archidekt.com/decks/3738599/war_games), [Federation Fleet](https://edhrec.com/precons/federation-fleet) et un EDHREC moyen. Figer les cas indisponibles avec des données de test documentées. |
| J3 · Éditions | Six Îles avec plus de 2 000 propositions, langues FR/EN, foil, full art, même extension dans les deux langues, Syr Konrad, Goblin Chirurgeon, Wheel of Fortune, Balin’s Tomb, Castle Shimura, Cast-Off Consort, Worn Powerstone (ltc), image localisée indisponible. |
| J4 · Faces et tokens | Witch Enchanter, Nicol Bolas, the Ravager, Mosswood Dreadknight, deux faces à 160 et 297 DPI, une face absente, token explicite, plusieurs producteurs, Treasure, Goblin et Goblin Shaman, Orc Army, Manifest, Foretell, Adventure et marqueurs auxiliaires. |
| J5 · Travail de l’utilisateur | Cartes et dos personnalisés portrait, paysage, transparence, EXIF, fichier corrompu, sauvegardes Windows v1 complètes et interrompues, ZIP web, longues listes de decks. Images synthétiques avec numéro de copie, repères d’orientation et couleurs asymétriques. |
| J6 · Tailles | 0, 1, 8, 9, 10 et 19 faces pour la pagination. 25, 100 et 250 cartes pour la fluidité. Seuils de 199, 200 et 201 DPI avant arrondi, définition inconnue et fichier illisible. |

### Comparer aux étapes importantes

Après import, préparation, modification, réouverture et export, produire un relevé commun aux deux versions, à partir de leurs sorties respectives. Ne jamais fabriquer les attentes du bureau à partir du code web.

- Comparer le rôle, l’ordre, la quantité, les langues, les avertissements, les identités et producteurs des jetons. Comparer les éditions en conservant **multiplicité et ordre** en plus de l’ensemble des identifiants. Relever fournisseur, langue, extension, numéro, variantes, faces et meilleur format.
- Pour chaque exemplaire, conserver l’édition, le mode de face, l’indice réel de face, les dimensions, le DPI non arrondi et le SHA-256 de l’original. Séparer les identifiants techniques éphémères des identités métier. Pour l’aléatoire, injecter le même tirage si possible et comparer surtout les choix admissibles et les autres exemplaires.
- Produire la suite ordonnée attendue des emplacements imprimés, y compris les jetons, les dos et les cases inoccupées. Relier chaque emplacement à sa ligne et à son fichier. Comparer le PDF à cette suite indépendamment du moteur qui l’a produit.

## 4. Grille des opérations à rejouer

Les 49 identifiants ci-dessous couvrent 11 domaines. Chaque identifiant désigne une famille de contrôles, à détailler dans le registre. Les modules cités sont des points de départ à examiner. Leur présence ne valide aucune ligne à elle seule. Les noms courts renvoient à `tests/test_<nom>.py` pour les deux dépôts et à `frontend/tests/<nom>.spec.ts` pour Chromium.

### A · Démarrage et environnement

- [ ] **A01** — Installer puis démarrer sur Windows 10 et 11 vierges, relancer sans réinstallation et tester chemin avec espaces, droits limités, outil manquant et port occupé. Vérifier navigateur, santé du service, journal et arrêt.
- [ ] **A02** — Contrôler le lancement depuis les sources et l’exécutable, l’icône, le thème initial, les palettes classique/Phyrexian, le mode clair/sombre et la mémorisation effective. Tester la lisibilité à 200 %.
- [ ] **A03** — Déplacer l’application sur le second écran. Ouvrir édition, reprise, qualité et confirmations. Contrôler le focus, le retour au point de départ, la fermeture et la visibilité des boutons.
- [ ] **A04** — Recenser les usages de prototype.py, y compris sans PDF, langues, jetons, sélection existante, chemins, calibration, dos et duplex. Pour chacun, identifier le parcours web ou l’API correspondante et signaler les usages sans équivalent.

Windows · `windows_shell`, `data_dir_override`, `dialog_placement`. Web · `windows_installers`, `contracts`. Chromium · `foundation`, `accessibility_extra`.

### B · Saisie et import

- [ ] **B01** — Rejouer J1 au collage et par fichier. Comparer quantités implicites, 1x, doublons, noms complexes, cartes doubles, codes avec ou sans numéro, foil, catégories, étiquettes et commandants explicites.
- [ ] **B02** — Essayer deux cartes sur une ligne, une quantité invalide, une ligne vide, plusieurs URL ou une URL accompagnée de texte. Comparer les erreurs, le numéro de ligne, le maintien de la saisie et l’absence de lancement intempestif.
- [ ] **B03** — Importer J2 et comparer les lignes à la source. Vérifier partenaires, exclusion des réserves et de Considering selon le format, commandant unique dans War Games et jetons explicites. Comparer lien et liste lorsque les informations de rôle sont identiques.
- [ ] **B04** — Simuler lien privé, fournisseur absent, redirection refusée, délai dépassé et réponse invalide. Conserver le deck déjà ouvert et permettre une nouvelle tentative.

Windows · `input_parsing`, `public_deck_import`. Web · `deck_imports`, `preparation_api`. Chromium · `preparation`.

### C · Catalogues et originaux

- [ ] **C01** — Rechercher J3 en FR, EN et FR+EN, sources disponibles séparément puis ensemble. Comparer toutes les pages et le choix initial, y compris français de résolution inférieure, repli annoncé et cas sans résultat.
- [ ] **C02** — Tester alias uniquement après recherche infructueuse, homonymes, Secret Lair, numéro atypique, cartes promotionnelles et bandeau Localized Image Not Available. Vérifier la bonne identité, les langues de repli et les propositions supplémentaires.
- [ ] **C03** — Vérifier PNG puis formats de repli Scryfall et image principale Gatherer. Aucun aperçu ne doit devenir l’original. Si le meilleur fichier échoue, vérifier mesure, avertissement et choix explicite de l’alternative.
- [ ] **C04** — Rejouer téléchargement interrompu, reprise Range, fichier tronqué, JPEG invalide, image unie bleue et cache altéré. Vérifier la nouvelle tentative, la vignette 404, l’invalidation et l’absence de contamination entre cartes.
- [ ] **C05** — Comparer résultats séquentiels et parallèles, cache vide puis chaud. Injecter 429, 503, pagination incomplète et réponses tardives. Vérifier limitation partagée, avertissements, absence de doublons et de téléchargement inutile.

Windows · `alternate_names`, `exhaustive_editions`, `gatherer_catalog`, `scryfall_behaviors`, `placeholder_images`, `image_cache`, `image_parallel`, `metadata_parallel`, `image_fingerprints`. Web · `providers`, `preparation_fallback`, `preparation_parallel`, `image_cache`, `exif_orientation`, `performance_equivalence`. Chromium · `incremental`, `gallery`.

### D · Jetons, aides et marqueurs

- [ ] **D01** — Préparer J4 avec et sans recherche automatique. Conserver les lignes de jetons explicites. Vérifier les cartes liées aux deux faces et les aides sans relation directe, y compris expérience, énergie, bénédiction de la cité et monarque.
- [ ] **D02** — Comparer producteurs, variantes, quantités, illustrations, langue, règles de repli et choix par défaut. Distinguer les homonymes et les noms approchants. Examiner Treasure sur les deux Moxfield.
- [ ] **D03** — Ajouter manuellement un jeton, changer ses quantités et ses éditions par exemplaire, retirer et réintroduire. Compter les emplacements du PDF et contrôler la reprise.

Windows · `accessory_tokens`, `scryfall_token_filter`. Web · `preparation_tokens`, `providers`. Chromium · `preparation`, `deckview`.

### E · Édition par exemplaire

- [ ] **E01** — Ouvrir une carte seule, six copies, puis un jeton. Contrôler taille mémorisée, redimensionnement, liste des copies, numéro, extension et DPI complets, aperçu grand format et survol temporaire réversible.
- [ ] **E02** — Tester galerie longue, chargement des DPI en arrière-plan, ancrage du défilement, survol, clic, flèches, clavier, Début/Fin, pages, Entrée et Échap. Aucune édition étrangère lors du recyclage.
- [ ] **E03** — Changer l’extension de la sixième Île uniquement. Vérifier les cinq autres, annuler puis appliquer, changer de vue et rouvrir. Refaire le test sur une carte unique et un jeton.
- [ ] **E04** — Comparer langues, extension, Full art, Foil et filtre DPI dans la fenêtre et en préparation. Tester aléatoire ciblé et global, zéro, un ou plusieurs résultats. Le domaine de sélection respecte les filtres.
- [ ] **E05** — Choisir les deux faces puis chacune seule. Vérifier les sélections communes du bureau et les choix individuels supplémentaires du web, y compris après changement de quantité ou d’édition.
- [ ] **E06** — Tester précédent, suivant, Ctrl+Entrée, retrait depuis le dialogue et dernière carte visible. Sauter les cartes non imprimables. Appliquer avant le passage à l’impression. En cas d’échec, conserver le dialogue et les choix.

Windows · `edition_dialog_behavior`, `edition_dialog_state`, `edition_dialog_two_panes`, `edition_gallery_rules`, `edition_previews`. Web · `entry_editing`, `preparation_fallback`. Chromium · `edition`, `gallery`, `incremental`.

### F · Préparation, progression et navigation

- [ ] **F01** — Vérifier options initiales, résumé, repli des paramètres, accès au journal et choix de langues pour la préparation suivante. Modifier les réglages sans effacer le deck chargé.
- [ ] **F02** — Comparer noms immédiats, images progressives, étapes, totaux cartes et jetons, durée finale, erreurs, notifications visuelles et son en fin de préparation et de PDF. Tester son bloqué par le navigateur.
- [ ] **F03** — Comparer sections non vides et ordre, commandants, types FR/EN multiples, priorité créature/planeswalker, clan, autres types et tokens. Contrôler exemplaires, cartes distinctes, avec et sans jetons et introuvables.
- [ ] **F04** — Passer de la grille initiale à six colonnes aux options 3 à 8 quand elles tiennent, puis à la liste. Vérifier titres fixes, noms longs, édition, symboles de mana, zoom sur image ou texte, copie du nom et collage externe.
- [ ] **F05** — Combiner recherche FR/EN, accents, sélection de types, tout afficher/masquer, fermeture des filtres et retour de dialogue. Le filtrage visuel conserve les cartes à imprimer et la position.
- [ ] **F06** — Vérifier filtres langue sans case, extension et langue sans doublon, union Full art/Foil, seuil de 200 DPI et repli. Distinguer filtrage et application globale de l’extension aux cartes compatibles. Vérifier flèches d’édition et stabilité des images.

Windows · `gui_behaviors`, `preparation_header`, `processing_feedback`, `list_view`, `preview_filters`, `mana_cost`. Web · `jobs`, `preparation_api`. Chromium · `preparation`, `deckview`, `mana`, `foundation`.

### G · Modification et personnalisation

- [ ] **G01** — Ajouter une ligne ou plusieurs cartes à un deck déjà préparé. Tester doublons, jetons, annulation et erreur partielle sans altérer les choix précédents.
- [ ] **G02** — Utiliser +, −, saisie, zéro et retrait partiel ou complet. Annuler puis confirmer. Comparer copies survivantes, réintégration, dernier exemplaire et comportement du deck vide.
- [ ] **G03** — Créer et annuler une carte personnalisée. Vérifier nom, type imposé, quantité, image obligatoire, conseils de dimensions et validation des fichiers.
- [ ] **G04** — Ajouter une édition personnelle à une carte existante. Tester J5, changement d’avis, application et suivant, fermeture, redémarrage, orientation et pixels au PDF.

Windows · `add_to_prepared_deck`, `custom_card_form`, `print_removal`. Web · `deck_extension`, `entry_editing`. Chromium · `deckview`, `edition`.

### H · Qualité et correction avant impression

- [ ] **H01** — Rejouer les seuils de J6. Comparer avant arrondi le minimum des seules faces imprimées. Distinguer mesure en attente, faible résolution, original absent et visuel inutilisable.
- [ ] **H02** — Identifier carte, copie et face en cause. Ouvrir une alerte puis toutes les alertes, passer à l’impression, revenir et vérifier filtres et sortie de la vue qualité. Masquer l’action quand il ne reste rien à corriger.
- [ ] **H03** — Rechercher la meilleure variante française, à défaut anglaise, et tester un catalogue partiellement mesuré. Comparer gain annoncé et choix réellement appliqué. Ne modifier aucun exemplaire sans action.
- [ ] **H04** — Refuser puis confirmer le risque de basse résolution. Vérifier le blocage d’un original manquant et l’absence de case blanche ou de remplacement par une vignette.

Windows · `progressive_quality`, `preview_filters`. Web · `export_api`, `entry_editing`, `pdf_export`. Chromium · `edition`, `print`.

### I · Sauvegarde, reprise, bibliothèque et cache

- [ ] **I01** — Enregistrer manuellement avec un ou plusieurs commandants puis sans commandant. Vérifier nom suggéré, nom libre, couverture par défaut, sélection et annulation. Contrôler chemin, collisions et réouverture.
- [ ] **I02** — Comparer bibliothèque en grille et liste, identité couleur de toutes les cartes actives, couvertures, recherche, titres longs, progression, fichier illisible et actualisation après modification. Mesurer une bibliothèque volumineuse.
- [ ] **I03** — Interrompre à l’import, aux métadonnées, aux images, aux jetons et pendant un ajout. Tester arrêt, fermeture normale, fermeture d’onglet, arrêt brutal du serveur et reprise. Sauvegarder dès que proposé et comparer au parcours continu.
- [ ] **I04** — Modifier une copie puis fermer après confirmation de sauvegarde. Relancer les processus. Tester reprendre, commencer un nouveau deck et restauration du dernier état cohérent si l’écriture suivante échoue.
- [ ] **I05** — Importer JSON v1 et dossier d’images associés via ZIP, puis transférer un ZIP web sur une autre installation. Vérifier choix, personnalisations, faces, dos, réglages, limites, disque plein, archive invalide et originaux manquants.
- [ ] **I06** — Nettoyer uniquement le cache isolé. Comparer taille annoncée, contenus effacés, conservation des sauvegardes, personnalisations, PDF et dos, puis récupération des visuels et nouvel export.

Windows · `deck_session`, `saved_decks`, `cache_cleanup`. Web · `auto_checkpoint`, `checkpoint_api`, `preparation_checkpoint`, `extension_checkpoint`, `finished_drafts`, `library_api`, `deck_storage`, `desktop_import`, `storage_malformed`. Chromium · `library`, `incremental`.

### J · PDF et impression

- [ ] **J01** — Depuis un deck neuf et un deck repris, lancer en un clic. Vérifier nom du commandant, nom personnalisé, caractères interdits, collision, destination, progression, journal, arrêt, nouvelle tentative, téléchargement et ouverture.
- [ ] **J02** — Contrôler J6 en A4 avec 3 × 3 emplacements. Vérifier ordre des copies et faces, repères, marges, espacement et dernières pages. Vérifier qu’aucun filtre d’écran ne modifie la sortie.
- [ ] **J03** — Activer puis désactiver le duplex. Dos Magic par défaut, choix visuellement signalé, annulation du choix de fichier et dos personnalisé sur toutes les cartes. Tester face 2 imprimée et dos d’impression comme deux décisions distinctes.
- [ ] **J04** — Inspecter les objets PDF, comparer pixels, rendu, transparence, EXIF et JPEG. Vérifier les colonnes miroir, les cases vides et le tirage sur papier selon la procédure ci-dessous.

Windows · `pdf_output`, `pdf_quality`, `pdf_duplex`, `gui_duplex`, `export_stop`, `end_to_end`. Web · `desktop_pdf_parity`, `pdf_export`, `export_api`, `end_to_end_deck`. Chromium · `print`.

### K · Fluidité et accessibilité

- [ ] **K01** — Rejouer J2 et J6 à froid et à chaud. Chronométrer la première image peinte, la fin de préparation utilisable, la recherche, la galerie, l’enregistrement, la bibliothèque et l’export.
- [ ] **K02** — Mesurer défilement, mémoire, volume transféré et stabilité des choix avec de vraies images. Rejouer les changements rapides, le redimensionnement et la navigation sur cartes hors écran.
- [ ] **K03** — Parcourir tout au clavier et au lecteur d’écran, en thèmes clair et sombre, à 200 %, en fenêtre étroite et sur mobile tactile. Vérifier focus, aides, annonces de progression, erreurs et alternative au survol.

Windows · `preview_performance`, `perf_trace`, `benchmarks_smoke`. Web · `performance_equivalence`, `preparation_parallel`. Chromium · `scrollperf`, `accessibility_extra`, `foundation`.

## 5. Parcours complets obligatoires

Exécuter chaque parcours dans les deux applications. Pour le web, partir du lanceur, utiliser le vrai serveur et récupérer le fichier depuis le navigateur. Les assertions portent aussi sur les états intermédiaires afin de localiser la première divergence.

| Parcours | Actions à enchaîner | Ce qui ferait échouer le contrôle |
| --- | --- | --- |
| 1 · Impression rapide | Coller chacun des six liens, garder les réglages initiaux, préparer, contrôler les alertes, confirmer si nécessaire et exporter. Refaire le parcours avec une decklist et un fichier. | Carte ou jeton perdu ou ajouté, édition différente à données égales, deuxième clic nécessaire après validation, fichier incomplet. |
| 2 · Deck personnalisé | Préparer J3 et J4. Changer la sixième Île uniquement, changer la face d’une carte, ajouter une création et un jeton, enregistrer, fermer, redémarrer, rouvrir puis imprimer avec un dos personnalisé. | Un des cinq premiers choix change, une ressource personnalisée disparaît ou un dos se décale sur la dernière feuille. |
| 3 · Correction qualité | Prendre deux exemplaires avec des faces à 160 et 297 DPI. Inverser l’ordre de réception. Imprimer seulement la bonne face, puis inclure la faible, la corriger, revenir à la grille et exporter. | Fausse alerte, mauvais exemplaire ciblé, filtre qualité persistant, impression du mauvais côté ou de la mauvaise image. |
| 4 · Incident et récupération | Simuler une panne après publication de cartes, reprendre, interrompre un ajout, relancer puis annuler un premier PDF. Recommencer et comparer au parcours sans interruption. | Choix validé perdu, entrée en double, réponse tardive écrasant le deck courant ou PDF partiel présenté comme réussi. |
| 5 · Migration | Sauvegarder sur Windows, transférer vers le web, ouvrir la bibliothèque, nettoyer le cache jetable, reprendre et exporter. Transférer ensuite le ZIP web dans une seconde installation vierge. | Une opération est impossible, une image est substituée, la copie dépend du dossier d’origine ou la sauvegarde source est altérée. |

## 6. Prouver la fidélité et la performance

**Contrôle PDF indépendant.** Partir des [références desktop existantes](../docs/validation-plan-04.md) et de `tests/test_desktop_pdf_parity.py`. Ne jamais régénérer une référence pour faire disparaître un écart. Comparer les documents à choix et réglages identiques, même si les deux choix par défaut divergent. Conserver alors les deux constats séparés.

- Lire les dimensions et matrices avec un lecteur PDF indépendant. A4, 180 × 252 points par carte (63,5 × 88,9 mm), intervalle de 1,44 point (0,508 mm). Vérifier à 0,001 point près la géométrie numérique, les traits de coupe et l’absence de mise à l’échelle imprévue. En duplex bord long, la position recto (ligne, colonne) correspond au verso (ligne, 2 − colonne), indices de 0 à 2. Contrôler chaque case vide.
- Comparer les octets de l’original, la résolution intégrée, le flux JPEG lorsqu’il est incorporé tel quel, les pixels décodés et l’alpha des autres images après orientation. Conserver le contrôle historique à 72 DPI et compléter à 300 DPI avec le même moteur de rendu des deux côtés. Examiner les zones discordantes, y compris le texte fin. Une tolérance de rasterisation ne justifie jamais un original dégradé.
- Imprimer les deux PDF sur le même matériel à 100 %, sans ajustement automatique, en simple puis en duplex avec chaque dos. Mesurer largeur, hauteur, espacement et décalage sur les quatre coins et au centre. Archiver les mesures en mm, le modèle, le pilote, le papier et les réglages. Séparer erreur du fichier et marge mécanique. Garder la validation physique ouverte jusqu’au tirage effectif.

**Garde-fous du [plan 06](../docs/validation-plan-06.md).** Conserver la cible de 120 s par deck de 100 cartes à froid et 4 s pour l’export sur le poste de référence. Suivre séparément les cibles de 5 s à chaud et pour la première image. Ne pas confondre publication serveur et affichage réel. Effectuer trois mesures locales identiques par configuration et publier la médiane et l’étendue. Sur le réseau, consigner le nombre réel d’essais, échecs et 429. Pour le défilement, relever p50, p95 et maximum par vue. Toute différence de contenu invalide la comparaison de vitesse jusqu’à explication.

## 7. Ordre d’exécution et livrables

| Passe | Travail | Condition de sortie |
| --- | --- | --- |
| 1 · Référence | Inventaire détaillé A à K, registre et jeux J1 à J6, relevés Windows | Chaque action, y compris celles sans test, est reliée à un scénario et à un attendu observé ou identifié comme inconnu. |
| 2 · Risques d’impression | Reproduire les écarts P0, puis les parcours 2, 3 et 5 | Les écarts sont reproductibles et localisés. Chaque écart confirmé reçoit un test de non-régression avant correction. |
| 3 · Couverture | Exécuter tous les autres scénarios et les parcours 1 et 4. Corriger les écarts confirmés par lots. | Les contrôles ciblés passent après correction. Les cas encore indisponibles restent au registre. |
| 4 · Validation finale | Rejouer les suites complètes sur la même révision, le réseau, l’accessibilité, le matériel et la copie propre. | Conserver les rapports, comparer au plan 06 et faire relire indépendamment les résultats et les corrections. |
| 5 · Décision | Publier le registre et le bilan, avec liens vers les preuves, les anomalies et les décisions. | Annoncer les nombres exacts, la couverture, la parité stricte, les équivalences approuvées et les réserves. |

### Commandes de contrôle à exécuter lors de la validation

Dans une copie isolée du tag Windows, suivre ses instructions de test. Sur Windows, lancer les essais Tk via le lanceur du dépôt. Dans le dépôt web, après installation des dépendances verrouillées, reprendre les [contrôles du README](../README.md) et activer explicitement les mesures de défilement.

```powershell
# Dépôt Windows v1.5.6, données de test isolées
uv run python tools/headless.py uv run pytest
uv run python tools/headless.py uv run pytest -m benchmark

# Dépôt web, depuis sa racine dans un autre terminal
uv run ruff check .
uv run pyright
uv run pytest
pnpm --dir frontend typecheck
pnpm --dir frontend build
pnpm --dir frontend test
$env:BENCH_SCROLL = '1'
pnpm --dir frontend exec playwright test tests/scrollperf.spec.ts --workers 1
```

Utiliser des dossiers temporaires neufs pour `PHYREXIAN_DATA_DIR` côté bureau et pour `PHYREXIAN_CACHE_DIR` et `PHYREXIAN_DECK_DIR` côté web. Ne jamais vider un cache utilisateur ou modifier ses decks pour construire un cas de test. Les commandes existantes ne couvrent pas encore toute la comparaison intégrée décrite ici.

**Règle de conclusion.** Le verdict « 100 % identique » exige un inventaire recoupé, toutes les capacités strictement conformes et toutes les preuves prévues disponibles sur la version finale. Si des adaptations navigateur ont été approuvées, présenter le taux strict et le taux fonctionnel séparément. Ce dernier ajoute au numérateur les capacités dont tous les scénarios sont identiques ou approuvés comme équivalents. Toute fonction absente, bloquée ou non testée interdit de conclure à 100 %. Publier explicitement les limites matérielles et les défauts de référence, même si les suites automatisées sont vertes.
