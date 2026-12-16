# Phyrexian Duplicator Web App — Travaux restants

État du 16 décembre 2026. Cette feuille de route ordonne les travaux ouverts des plans 01 à 05. Elle s’appuie sur la [matrice de parité Windows v1.5.6](../docs/parite-desktop.md), les [contrats](../docs/contrats.md) et le [dernier bilan](../docs/validation-plan-05.md).

**Validation du 16 décembre 2026.** Après les [mesures du plan 06](../docs/validation-plan-06.md), le [plan 07 de vérification de la parité Windows/Web](07-validation-parite-python-web.md) organise la comparaison avec la v1.5.6. Le [registre d’exécution](../docs/validation-plan-07.md) distingue les résultats obtenus pour les 49 groupes et les comparaisons restantes.

## Ce que l’utilisateur doit pouvoir faire

**Partir d’une decklist ou d’un lien, choisir ses visuels dans le navigateur et imprimer des proxys Magic nets, aux bonnes dimensions, sans perdre son travail.** Une personne qui accepte les choix proposés doit pouvoir aller directement à l’impression. Une personne qui veut adapter chaque exemplaire doit pouvoir le faire sans modifier les autres.

- **Importer → Préparer → Imprimer.** Garder les actions courantes visibles, les réglages avancés à la demande et une indication claire de l’étape en cours. Conserver la palette Phyrexian charbon, blanc os et rouge, avec thème clair.
- **Préserver la qualité.** Le PDF utilise les originaux choisis. Les vignettes servent uniquement à l’écran. Ni une optimisation, ni un filtre, ni une recommandation ne change un choix validé.
- **Retrouver les fonctions de la v1.5.6.** Pour chaque ligne de la matrice, associer un test, un résultat manuel daté ou un écart explicitement accepté. Une différence imposée par le navigateur doit offrir une action équivalente compréhensible.

**Cible proposée pour la première livraison** — application web locale, installable et lançable par double-clic sous Windows. Une mise en ligne privée ou publique demande une décision distincte.

## Point de départ

| Plan initial | Acquis à conserver | Travail ouvert |
|---|---|---|
| [01 · Fondations](01-fondations-et-parite.md) | Architecture, recherche UX, outils, lanceurs et intégration continue | Reproduction depuis une copie propre et un Windows vierge |
| [02 · Moteur](02-moteur-sources-et-images.md) | Import, recherche FR/EN, tokens, cache, préparation progressive | Comparaison avec le desktop sur des decks réels, qualité des données et coût réseau |
| [03 · Préparation](03-interface-phyrexian-preparation.md) | Grille, liste, recherche, galerie par exemplaire, visuels personnalisés, navigation entre cartes, filtres, journal et reprise ([passe du 16 décembre](../docs/validation-plan-03.md#écran-de-préparation-passe-du-16-décembre-2026)) | Accessibilité sur appareils réels, fluidité avec de vrais visuels et préparation réelle chronométrée |
| [04 · Sauvegardes et impression](04-sauvegardes-et-impression.md) | Bibliothèque, reprise, ZIP, PDF A4 et contrôles de rendu | Aide au choix des visuels, compatibilité desktop restante et tirages physiques |
| [05 · Validation](05-validation-performance-et-livraison.md) | Tests automatisés et mesures hors ligne | Parcours complets sur données réelles, relecture indépendante et livraison |

Le bilan précédent compte 130 tests Python et 45 scénarios Chromium, dont 12 mesures de défilement. Les mesures d’interface utilisaient des images de 1 pixel. L’essai PDF de 100 exemplaires utilisait 89 cartes en cache et 11 exemplaires ajoutés en mémoire. Ces résultats servent de référence pour les prochains essais.

## Ordre de réalisation

### 1. Garantir que la carte vérifiée est celle qui sera imprimée

**Priorité immédiate · Plans 02, 03 et 04.** Commencer par un test de non-régression avant de modifier les écrans.

- [ ] Unifier le contrôle des faces et des DPI entre `DeckView.tsx`, `EditionDialog.tsx`, `PrintPanel.tsx` et les vérifications de `export_api.py`. La préparation utilise `face_index` et l’écran PDF utilise actuellement la position. Tester des faces inversées, une face absente et des choix distincts par exemplaire.
- [ ] Identifier précisément la carte, le numéro d’exemplaire et la face à corriger. Distinguer une résolution inconnue, une valeur strictement inférieure à 200 DPI et un original absent. Tester 199, 200 et 201 DPI avant arrondi.
- [x] Proposer la meilleure variante française mesurée, à défaut une anglaise si aucune française n’est disponible. Indiquer l’extension, la source, la langue et le gain de DPI. Signaler une comparaison partielle si toutes les éditions n’ont pas été mesurées. Limiter les chargements et ne jamais remplacer le visuel automatiquement.
- [ ] Depuis l’impression, ouvrir directement l’exemplaire concerné ou tous les visuels à vérifier. Au retour, retrouver les filtres, la position et les réglages PDF. Demander confirmation pour une faible résolution. Bloquer uniquement un export incomplet ou invalide avec une action de correction.

**Validation.** Deux exemplaires d’une carte double face, dont un verso à 160 DPI et un recto à 297 DPI. L’alerte suit uniquement les faces retenues. Après correction, réouverture et export, vérifier les images intégrées et les positions. Un original absent ne doit jamais produire une case blanche silencieuse.

### 2. Finir le parcours de préparation

**Plans 01 et 03.** Garder les choix simples rapides, y compris au clavier.

- [x] Harmoniser la numérotation des étapes entre la navigation et l’écran d’impression. Distinguer les pages de la galerie des actions « Carte précédente », « Appliquer et passer à la suivante » et, sur la dernière, « Appliquer et passer à l’impression ». En cas d’échec, conserver le dialogue et les choix.
- [x] Restaurer les raccourcis de changement d’édition en grille et en liste. Vérifier le nombre de colonnes, le zoom, le focus et la position après modification. Distinguer filtrage des cartes visibles, filtrage des éditions et application explicite d’une extension aux cartes compatibles.
- [x] Tester FR/EN, aucune langue cochée dans les filtres, extension et langue sans doublons, Full art ou Foil, seuil de 200 DPI et repli si aucune édition ne convient. Distinguer les mesures en attente. Tester les choix aléatoires ciblés et globaux.
- [x] Afficher durée, étape, compteurs cartes et tokens, arrêt demandé puis confirmé. Fournir un journal consultable des erreurs avec une action de reprise. Vérifier qu’une réponse tardive de préparation ou d’export ne remplace jamais le travail actif.

**Validation.** Sur six exemplaires d’un terrain à plus de 2 000 éditions, modifier uniquement le sixième, filtrer, revenir à la carte précédente puis imprimer. Les cinq premiers choix, la position et les quantités restent intacts. Rejouer avec un token et un exemplaire unique.

### 3. Prouver la fidélité des imports et des éditions

**Plans 02 et 05.** Constituer le corpus dès le début du lot 1. Réutiliser les mêmes données dans les lots suivants.

- [ ] Comparer texte, fichier et liens publics Moxfield, Archidekt et EDHREC avec Windows v1.5.6. Figer les entrées de référence et dater les essais en ligne. Contrôler commandants, quantités, sections exclues et erreurs de saisie.
- [ ] Comparer les ensembles d’impressions par source, identifiant, langue, extension, numéro et faces. Inclure noms alternatifs, Secret Lair, cartes sans français, illustrations indisponibles et homonymes. Examiner chaque différence au lieu de comparer seulement les totaux.
- [ ] Vérifier tokens explicites, relations des deux faces, marqueurs auxiliaires et variantes de même nom. Prévoir un ajout manuel si les données manquent. Couvrir les erreurs partielles, interruptions, délais et réponses 429 sans multiplier les appels.

**Validation.** Publier une table attendu/obtenu par source et des tests hors ligne pour les différences corrigées. Conserver les jeux de tests indépendants des données privées et des changements des fournisseurs.

### 4. Rendre la reprise et la bibliothèque fiables sur la durée

**Plans 02 et 04.** S’appuyer sur la sauvegarde automatique et les ZIP existants.

- [x] Étendre l’import desktop aux préparations interrompues et aux visuels personnalisés multifaces. Si une version ne conserve pas assez d’information, préciser ce qui manque et garder l’archive intacte.
- [ ] Vérifier couverture, commandants multiples, identité couleur, recherche, titres longs, grille et liste. Mesurer l’ouverture d’une bibliothèque volumineuse et afficher une progression réelle lorsque le total est connu.
- [ ] Tester fermeture pendant un ajout, reprise après redémarrage, copie portable sur un autre PC, disque plein, ZIP corrompu et limites de taille. Vérifier aussi les choix de dos et les visuels personnalisés.
- [x] Définir un nettoyage sélectif du cache avec taille récupérable et protection des originaux encore utilisés, des sauvegardes et des brouillons.

**Validation.** Sur une copie isolée, enregistrer, fermer, nettoyer le cache jetable, rouvrir et exporter. Comparer les empreintes des originaux référencés, les quantités, les faces, les tokens et les réglages avant et après.

### 5. Optimiser sur des données représentatives

**Plans 02, 03 et 05.** Mesurer avant de changer le moteur.

- [ ] Mesurer les mêmes 25, 100 et 250 cartes à cache vide puis chaud, avec de vraies vignettes et un terrain à plus de 2 000 éditions. Séparer les essais locaux reproductibles des essais réseau autorisés. Répéter les mesures locales sur la même machine.
- [ ] Chronométrer import, catalogues, images, première carte visible, tokens, sauvegarde, recherche, galerie et PDF. Relever appels et octets par source, mémoire, taille du cache, intervalles de défilement médians, p95 et maximum.
- [ ] Profiler les relectures d’images, copies de données, écritures de reprise et transferts complets de progression. Le précédent passage à cache chaud a évité les téléchargements sans accélération nette sur 100 et 250 cartes simulées. Comparer un index local de métadonnées à la recherche actuelle seulement si les mesures le justifient.

**Validation.** Présenter les résultats avant/après, les conditions et les écarts de contenu. Refuser tout gain obtenu en omettant une édition, une face ou une relation connue, ou en réduisant la qualité du PDF.

### 6. Valider puis livrer la version locale

**Plans 01, 04 et 05.** Exécuter sur une copie propre contenant tous les fichiers nécessaires, y compris les modules et tests encore non suivis.

- [ ] Ajouter un contrôle Windows à la CI actuellement sous Ubuntu. Vérifier sur un PC vierge le double-clic sur `install.bat`, puis `start.bat`, le navigateur, le second lancement et les erreurs courantes. Documenter les droits nécessaires.
- [ ] Faire réaliser sans guidage l’import, le changement d’une édition, la reprise et l’impression. Contrôler clavier, lecteur d’écran, zoom à 200 %, tactile réel, contrastes et thèmes. Corriger les obstacles observés.
- [ ] Partir d’un lien public de 100 cartes, choisir plusieurs visuels, ajouter un token, sauvegarder, redémarrer puis générer le PDF au premier clic. Vérifier le nom proposé, le nom libre, le téléchargement et l’ouverture selon les possibilités du navigateur.
- [ ] Comparer au PDF Windows les originaux, le rendu, l’ordre des cartes, une dernière page partielle, les repères et le miroir des dos. Imprimer en A4 à 100 %, retournement bord long, avec dos classique puis personnalisé. Mesurer 63,5 × 88,9 mm, l’écart de 0,508 mm dans le PDF et le décalage sur papier. Consigner matériel, pilote, réglages et résultats.
- [ ] Rejouer les [contrôles du README](../README.md), les benchmarks et une relecture indépendante avec `web_reviewer`. Relier chaque écart aux tests et obtenir une décision sur les différences restantes avant de préparer la livraison.

**Décision de livraison.** Documenter séparément les résultats automatisés, les essais physiques et les limites acceptées. Pour tout hébergement partagé, vérifier auparavant les conditions des fournisseurs et les droits des visuels, puis prévoir authentification, isolation des decks, confidentialité, quotas, sauvegardes et protection des accès réseau. L’API de développement reste locale.

## Première modification à réaliser

Écrire le scénario du lot 1 dans les tests de préparation et d’impression, puis partager le calcul des DPI des faces sélectionnées. Faire passer ce scénario jusqu’au PDF avant de développer les recommandations. Cette séquence fournit une référence de qualité pour les optimisations suivantes.
