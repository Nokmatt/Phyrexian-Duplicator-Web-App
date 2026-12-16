# Plan 06 — Optimisation des performances

État du 16 décembre 2026. Ce plan complète les plans 01 à 05 et la [feuille de route](feuille-de-route.md). Il ne modifie aucune fonctionnalité : il réduit les temps d’attente.

**Résultats mesurés sur Windows.** Le [bilan du plan 06](../docs/validation-plan-06.md) donne les résultats sur les six decks, les contrôles d’équivalence et les objectifs secondaires restant à atteindre. Le diagnostic et les estimations ci-dessous décrivent le point de départ avant optimisation.

## Objectif

Préparer un deck de 100 cartes aussi vite que la version Windows (2 minutes ou moins avec des caches vides), afficher la galerie et générer le PDF sans attente inutile, **sans rien changer aux images imprimées, aux visuels affichés ni au PDF final**.

## Règles de qualité non négociables

Ces règles s’appliquent à chaque étape. Une optimisation qui en enfreint une est abandonnée.

1. **Originaux intacts.** Le fichier en cache est, octet pour octet, celui servi par le fournisseur. Même format préféré qu’aujourd’hui (`png`, puis `large`, puis `normal`). Aucune recompression, aucun redimensionnement.
2. **Mêmes choix.** Pour une même decklist et les mêmes réponses des fournisseurs, les éditions candidates, l’édition retenue, les avertissements et les tokens sont identiques à ceux d’aujourd’hui.
3. **PDF identique.** Mêmes pages, mêmes positions, 63,5 × 88,9 mm, espacement 0,508 mm, mêmes repères. Les flux d’images intégrés restent identiques : JPEG intégrés tels quels, PNG décodés puis compressés sans perte.
4. **Vignettes identiques à l’écran.** Mêmes pixels (même taille, même filtre LANCZOS). Seuls le moment du calcul et la mise en cache changent. Les vignettes ne servent jamais au PDF.
5. **Meilleure source, meilleur fichier.** Chaque carte est recherchée sur Scryfall **et** sur Gatherer, et l’original téléchargé est toujours le fichier de plus haute qualité proposé par la source (étape 0 bis).
6. **Fournisseurs respectés.** Les cadences actuelles sont conservées : Scryfall 0,5 s entre deux requêtes d’API, Gatherer 0,25 s entre deux départs et 5 requêtes simultanées au plus. La [documentation Scryfall](https://scryfall.com/docs/api/rate-limits) limite `/cards/search` à 2 requêtes par seconde : cette cadence ne peut pas être accélérée. Les hôtes d’images `*.scryfall.io` n’ont pas de limite.
7. **Sécurité inchangée.** Hôtes autorisés, adresses publiques uniquement, TLS vérifié sur le nom d’hôte, limites de taille et de pixels.

## Diagnostic

### Ce que fait le desktop et que le web ne fait pas

| Étape | Desktop (`gui.py`, `gatherer.py`) | Web aujourd’hui |
|---|---|---|
| Recherche Gatherer | 5 recherches en parallèle (`iter_printings`) | Une carte à la fois (`preparation.py`, boucle `for index in range(...)`) |
| Recherche Scryfall | Lots de 8 noms, FR et EN dans la même requête (`prefetch_scryfall_printings`) | 2 requêtes par carte (FR puis EN). La fonction de lot existe dans `backend/legacy/providers.py` mais n’est jamais appelée |
| Choix de l’édition | 6 cartes en parallèle (`PREPARATION_WORKERS`) | Une carte à la fois |
| Images | 4 téléchargements en parallèle, séparés de la recherche | Téléchargement dans la même boucle : la carte suivante attend l’image précédente |
| Connexions HTTP | Sessions réutilisées (keep-alive) | Résolution DNS et nouvelle connexion TLS à **chaque** requête (`network.py::pin_public_host` remonte un adaptateur à chaque appel, `image_cache.py::_download` crée une session par image) |
| Tokens | Identification et préparation en parallèle (`pool.map`) | Un par un |
| Galerie d’éditions | Vignettes réduites officielles de Scryfall (`small`, `normal`) | Téléchargement de l’original complet (1 à 2 Mo) de chaque édition affichée, 30 par page |
| PDF | Images décodées et compressées dans 8 threads au plus, octets identiques | Une image à la fois, deux décodages par image |

### Coûts propres au web, mesurés

Mesures faites le 16 décembre 2026 dans un conteneur Linux, sans réseau, avec des images synthétiques de 745 × 1 040 px. Elles isolent le travail local du serveur. Elles donnent des ordres de grandeur et doivent être refaites sur le poste Windows (étape 0).

| Mesure | Résultat |
|---|---:|
| Préparation de 100 cartes, 1 édition par carte (banc existant `tools/benchmark_preparation.py`) | 2,0 à 3,5 s |
| Part de ce temps passée dans `Job.commit_checkpoint` (profil `cProfile`) | environ 95 % |
| Préparation de 100 cartes, 30 éditions par carte, **sans** écriture des points de reprise | 0,96 s |
| La même, **avec** les points de reprise | 21,8 s |
| Réponse de suivi `GET /api/preparations/{id}` en fin de préparation (100 cartes × 30 éditions) | 9,4 Mo |
| Temps serveur pour cette réponse (copie sous verrou + encodage) | environ 0,5 s, toutes les 0,9 s |
| Vignette d’un PNG de 1 Mo (`/images/{id}/thumbnail`), recalculée à chaque demande | environ 90 ms |
| Contrôle d’une image déjà en cache (`image_cache.py::_inspect`) | environ 28 ms |

Trois causes ressortent.

- **Points de reprise à coût quadratique.** Après chaque carte, tout le deck déjà préparé (avec toutes ses éditions candidates) est copié trois fois : `deepcopy(state)` puis `get_checkpoint()` dans `jobs.py`, puis `AutoCheckpointStore.schedule` dans `auto_checkpoint.py`. Le coût croît avec le carré du nombre de cartes et avec le nombre d’éditions. Un terrain à 2 000 éditions l’aggrave fortement. Chaque original est aussi relu, vérifié, haché et recopié dans le dossier du point de reprise, puis une nouvelle fois dans celui du brouillon terminé.
- **Suivi trop lourd.** Chaque interrogation renvoie le deck entier avec toutes les éditions candidates. La copie se fait sous le verrou du travail et ralentit la préparation. Le navigateur relit et compare plusieurs Mo chaque seconde. Les routes de modification (`update_quantity`, `update_selections`, `delete_entry`) renvoient elles aussi tout le deck, et `load_printing_images` copie tout le deck pour retrouver une seule carte, à chaque vignette de la galerie.
- **Images retraitées sans cache.** Chaque vignette est recalculée depuis l’original à chaque requête, sans en-tête de cache. Chaque accès à une image en cache la redécode en entier.

### Temps réseau, estimé

Je n’ai pas pu joindre Gatherer ni Scryfall depuis cet environnement. L’estimation suivante vient de la lecture du code et doit être confirmée à l’étape 0.

Pour chaque carte, le web enchaîne aujourd’hui en série la recherche Gatherer et ses pages de détail, la page d’impressions FR, une requête Scryfall FR, la page d’impressions EN, une requête Scryfall EN, puis le téléchargement de l’original. Chaque requête paie en plus une résolution DNS et une connexion TLS. Cela représente plusieurs secondes par carte, soit **de l’ordre de 5 à 10 minutes pour 100 cartes**, contre 2 minutes ou moins sur le desktop qui parallélise ces étapes.

Le plancher incompressible, commun aux deux versions, est la cadence de Gatherer (4 départs par seconde) multipliée par le nombre de pages à lire. C’est lui qui fixe les 2 minutes du desktop.

## Cibles

| Mesure (deck de 100 cartes) | Aujourd’hui | Cible |
|---|---:|---:|
| Préparation, caches vides, réseau réel | à mesurer (estimé 5 à 10 min) | ≤ 2 min, et au plus 10 % de plus que le desktop sur le même deck |
| Première carte visible | à mesurer | ≤ 5 s |
| Préparation, caches chauds | à mesurer | ≤ 5 s |
| Surcoût local (100 cartes × 30 éditions, hors réseau) | 21,8 s | ≤ 1,5 s |
| Réponse de suivi | 9,4 Mo, 0,5 s | ≤ 100 Ko, ≤ 10 ms |
| Vignette déjà calculée | 90 ms | ≤ 5 ms, et aucune requête si le navigateur l’a en cache |
| Page de galerie (30 éditions) | 30 originaux, 30 à 60 Mo | 30 images réduites, 1 à 3 Mo |
| Export PDF | 9,1 s ([bilan du plan 05](../docs/validation-plan-05.md), i7-6700K) | ≤ 4 s |

## Travail

Chaque étape est une branche et une demande de fusion séparées, mesurées avant et après. L’ordre va du gain le plus sûr au plus délicat.

### Étape 0 — Mesurer et poser les filets de qualité

Aucun changement de comportement. Cette étape conditionne toutes les autres.

1. **Empreintes de référence**, sur le modèle de `tests/fixtures/image_fingerprints.json` et `pdf_fingerprints.json` du desktop. Pour un deck synthétique fixe (cartes simples, double face, tokens, JPEG et PNG, orientation EXIF, recto verso) :
   - SHA-256 de chaque original en cache, égal aux octets servis par le faux fournisseur ;
   - SHA-256 des pixels de chaque image intégrée au PDF, géométrie de chaque page et rendu raster à 300 DPI ;
   - SHA-256 des pixels de chaque vignette ;
   - résultat complet de la préparation (candidates, édition retenue, exemplaires, avertissements, tokens) sous forme canonique.

   Ces empreintes ne sont **jamais régénérées** pendant ce plan.
2. **Test d’équivalence.** Conserver le parcours séquentiel actuel comme référence dans les tests. Le futur parcours parallèle doit produire exactement le même résultat, y compris avec des erreurs simulées (429, 503, page Gatherer vide, image absente) et des doublons dans la decklist.
3. **Banc étendu** (`tools/benchmark_preparation.py`) : 20 à 49 éditions par carte, un terrain à 2 000 éditions, latence simulée par fournisseur (`--latency-gatherer-ms`, `--latency-scryfall-ms`, `--latency-image-ms`, coût de connexion), tokens, et simulation des interrogations du navigateur pendant la préparation.
4. **Chronomètres par étape**, activés par `PHYREXIAN_PERF=1` comme sur le desktop : import, Gatherer, Scryfall, choix, téléchargement, contrôle d’image, point de reprise, publication, attente de cadence. Sans la variable, aucun coût.
5. **Mesure réelle de référence** sur le poste Windows : un deck public de 100 cartes, caches vides, sur le desktop puis sur le web, avec un deck différent par exécution comme dans `docs/performance.md` du desktop. Relever durée totale, première carte, temps par fournisseur et nombre de requêtes. Refaire la mesure en cache chaud.

**Fin de l’étape.** Les empreintes passent sur le code actuel. Le tableau « Aujourd’hui » ci-dessus est rempli avec des valeurs mesurées.

### Étape 0 bis — Garantir la meilleure qualité sur Scryfall et sur Gatherer

La recherche des visuels doit interroger **les deux sources**, et retenir pour chacune **le meilleur fichier qu’elle propose**. Cette étape le vérifie avant toute optimisation, puis le verrouille par des tests que les étapes suivantes ne peuvent pas contourner.

**Ce que fait le code aujourd’hui** (`backend/legacy/providers.py`, identique au desktop sur ces points) :

| Source | Recherche | Fichier retenu pour l’impression |
|---|---|---|
| Scryfall | `scryfall_printings_for_name`, en FR et en EN, toutes les impressions (`unique=prints`, variations et extras inclus) | `png` (745 × 1 040 px, la plus haute définition publiée par Scryfall), à défaut `large`, puis `normal` (`image_formats`, `printing_image_uri`) |
| Gatherer | `printings_for_language`, en FR et en EN : recherche, pages de détail et page d’impressions par langue | `imageUrls.default`, à défaut `medium` ; `small` ne sert jamais à l’impression (`_normalise_card`) |

Les résultats des deux sources sont fusionnés dans la liste des éditions candidates. Les images absentes ou de remplacement sont écartées (`has_printable_image`).

**À vérifier et à verrouiller :**

1. **Les deux sources sont toujours interrogées.** Test : pour chaque carte, la préparation appelle Gatherer et Scryfall dans chaque langue demandée, y compris quand la première source a déjà répondu, quand le lot Scryfall de l’étape 2 a rempli le cache, et quand une source est en erreur (l’autre reste utilisée, avec avertissement). Le journal de préparation indique, par carte, le nombre d’éditions trouvées par source.
2. **Le meilleur format est toujours demandé en premier.** Test sur des fiches Scryfall et Gatherer réalistes : l’adresse téléchargée est celle du `png` Scryfall ou du `default` Gatherer dès qu’elle existe. Aucune optimisation ne peut la remplacer par `large`, `normal`, `small`, `border_crop` ou une vignette.
3. **Contrôle sur données réelles** (poste Windows, pendant la mesure de l’étape 0) : sur un deck de 100 cartes, relever pour chaque original la source, le format, les dimensions et le DPI. Attendu : 745 × 1 040 px pour chaque `png` Scryfall. Vérifier sur quelques pages Gatherer que `default` est bien le plus grand fichier proposé par le site, et qu’aucune variante plus définie n’est ignorée. Comparer édition par édition avec le desktop sur le même deck : mêmes candidates, mêmes adresses, mêmes empreintes.
4. **Repli de format manquant sur le web.** Le desktop, quand le `png` choisi est indisponible, mesure les formats suivants et propose le meilleur comme édition supplémentaire, sans changer la sélection (`_format_fallbacks`, `_measure_format_fallbacks`). Le web se contente aujourd’hui de l’avertissement « Téléchargement de l’image impossible ». Porter ce repli, avec l’indication du format et du DPI obtenus.
5. **Qualité visible.** Afficher pour chaque édition la source (Scryfall ou Gatherer), le format et le DPI mesuré, et signaler les fichiers Scryfall de faible définition (`image_status` à `lowres`). La recommandation de la meilleure variante sous 200 DPI reste traitée par le point 1 de la [feuille de route](feuille-de-route.md) : elle compare les éditions des deux sources.
6. **Garde-fou pour l’étape 3.** Les images réduites de la galerie ne sont jamais enregistrées comme original ni utilisées pour mesurer le DPI. Test : après un parcours complet de la galerie, chaque fichier destiné au PDF provient de l’adresse de meilleure qualité de son édition.

**Fin de l’étape.** Tests des points 1, 2 et 6 en place et réussis sur le code actuel. Relevé réel du point 3 publié, sans écart avec le desktop ou avec écarts expliqués. Repli de format disponible.

### Étape 1 — Supprimer le surcoût local

Gain attendu : 20 s et plus sur un vrai deck, davantage avec des terrains. Aucun changement réseau.

1. **Points de reprise sans copie profonde.** Une entrée publiée n’est plus jamais modifiée pendant la préparation. Le code remplace déjà l’objet au lieu de le modifier pour les tokens existants ; il reste une exception à corriger, l’ajout de `producers` à un token après sa publication. Garantir cette règle par un test, puis remplacer les trois `deepcopy` par une copie de la liste des références. La sérialisation JSON reste dans le thread d’écriture.
2. **Écritures regroupées.** Le thread d’écriture fusionne déjà les demandes en attente. Ajouter un intervalle minimal d’environ 1 s entre deux écritures du manifeste. En cas d’arrêt brutal, on perd au plus 1 à 2 s de travail, refait depuis les caches à la reprise. Le format du fichier ne change pas : aucune migration. Si la mesure montre encore un coût sur les très gros decks, passer à un journal en ajout seul (une ligne par carte).
3. **Originaux sans double copie.** Dans le dossier du point de reprise et dans celui du brouillon, créer un lien physique vers l’original quand c’est possible (même volume), avec repli sur la copie actuelle. Le fichier en cache n’est jamais réécrit sur place (`part.replace(original)`), le lien reste donc exact. Conserver la vérification de l’empreinte. Ne valider chaque original qu’une fois à la fin au lieu de deux (`FinishedDraftStore.finalize` puis `load`).
4. **Suivi incrémental.** `GET /api/preparations/{id}?since=N` ne renvoie que les entrées publiées après la N-ième, plus les compteurs et les problèmes. Les entrées étant immuables pendant la préparation, leur JSON est encodé une seule fois et réutilisé.
5. **Entrées allégées.** La grille n’utilise que l’édition retenue et ses images. Les éditions candidates sont servies à la demande par `GET /api/preparations/{id}/entries/{index}/candidates` à l’ouverture de la fenêtre d’édition. Mettre à jour [`docs/contrats.md`](../docs/contrats.md) et les types TypeScript.
6. **Routes de modification.** Renvoyer uniquement l’entrée modifiée. Dans `load_printing_images`, lire l’entrée sous verrou au lieu de copier tout le deck.

**Fin de l’étape.** Surcoût local ≤ 1,5 s et réponse de suivi ≤ 100 Ko sur le banc. Reprise après interruption testée à chaque frontière. Empreintes inchangées.

### Étape 2 — Mettre le réseau au niveau du desktop

Gain attendu : le plus important, de plusieurs minutes à 2 minutes ou moins.

**2a. Connexions persistantes.**

- `network.py::pin_public_host` : garder l’adaptateur épinglé d’une session tant que la résolution DNS, revérifiée périodiquement (par exemple toutes les 60 s), renvoie la même adresse publique. Ne le remplacer que si l’adresse change. La connexion va toujours vers une adresse validée et le certificat reste vérifié sur le nom d’hôte.
- `image_cache.py::_download` : sessions épinglées réutilisées par hôte et par thread, au lieu d’une session et d’une résolution DNS par image.
- Tests : changement d’adresse simulé (rebinding), adresse privée refusée, expiration de la vérification. Relecture de sécurité avec le skill `web-review`.

**2b. Préparation en parallèle**, en reprenant le schéma éprouvé du desktop (`gui.py`, lignes 4490 à 4660) :

```
import du deck
 ├─ lots Scryfall : 2 threads, 8 noms par requête, FR + EN (remplit le cache disque)
 ├─ Gatherer : 5 recherches en parallèle, 0,25 s entre deux départs
 │    └─ préparation : 6 threads (attend son lot Scryfall, complète FR/EN, choisit l’édition)
 │         └─ images : 6 à 8 threads (télécharge l’original, le contrôle, calcule la vignette)
 └─ publication : un seul thread publie les cartes dans l’ordre du deck et écrit le point de reprise
tokens : identification par identifiant puis préparation, en parallèle
```

Points d’attention :

- **Ordre et reprise.** Les cartes sont calculées dans le désordre mais publiées dans l’ordre du deck. Le format du point de reprise (`next_index`) ne change pas. Les références de tokens sont ajoutées à la publication, dans l’ordre du deck, pour garder la même priorité qu’aujourd’hui.
- **Doublons.** Un même nom n’est recherché qu’une fois, même demandé par deux threads en même temps (un verrou ou un résultat partagé par nom, à la place du dictionnaire `entries` actuel).
- **Sessions.** Une session HTTP par thread pour les métadonnées, comme `metadata_session` sur le desktop, avec `trust_env = False` et l’épinglage.
- **Cadences partagées.** La limite Gatherer est aujourd’hui propre à chaque préparation. La rendre commune à l’application pour que deux préparations simultanées ne doublent pas le débit. Les terrains de base restent hors des lots Scryfall, comme sur le desktop.
- **Arrêt.** Chaque étape observe l’annulation. Les groupes de threads sont fermés sans laisser de travail orphelin ni de fichier partiel. Tester l’arrêt à chaque étape.
- **Erreurs.** Un fournisseur indisponible produit les mêmes avertissements qu’aujourd’hui. Un 429 suspend tous les threads du fournisseur concerné, pas seulement celui qui l’a reçu.
- **Progression.** Afficher des compteurs séparés comme sur le desktop : « Préparation des cartes 37/100 · Gatherer 52/100 · Scryfall 5/12 lots ».

**Fin de l’étape.** Test d’équivalence et empreintes inchangés. Sur deck réel, caches vides : ≤ 2 min et au plus 10 % de plus que le desktop. Aucun 429 supplémentaire dans le journal. Caches chauds : ≤ 5 s.

### Étape 3 — Images, vignettes et galerie

1. **Contrôle d’image mémorisé.** Enregistrer à côté de l’original le résultat du contrôle fait au téléchargement (dimensions, format, DPI, orientation EXIF), lié à la taille et à la date du fichier. Les accès suivants ne redécodent plus l’image. Le contrôle complet est conservé au téléchargement et avant l’export PDF.
2. **Vignettes en cache.** Calcul unique, juste après le téléchargement, dans le thread d’images. Stockage sur disque, clé formée de l’identité de l’original et de la taille. Réponse avec `Cache-Control: private, max-age=31536000, immutable` et `ETag` : l’identifiant de l’image dans l’URL est déjà une empreinte. Même filtre et même taille : pixels identiques, vérifiés par l’empreinte de l’étape 0.
3. **Galerie d’éditions.** Afficher les tuiles avec les images réduites officielles de Scryfall (`small` ou `normal`), comme le desktop (`thumbnail_faces`). Ajouter une route de vignette par édition qui ne télécharge pas l’original. L’original n’est téléchargé et mesuré que pour l’édition survolée en grand, choisie, ou examinée par la recommandation de qualité. Tant qu’il n’est pas mesuré, le DPI affiche « non mesuré ». Les éditions sans image réduite (Gatherer, visuels personnalisés) gardent le comportement actuel. Le PDF utilise toujours l’original de l’édition choisie, contrôlé au moment du choix.
4. **Nettoyage.** Inclure les vignettes et les fiches de contrôle dans la suppression du cache et dans les limites de stockage.

**Fin de l’étape.** Vignette déjà calculée ≤ 5 ms. Une page de galerie ne télécharge plus aucun original avant un choix. Parcours Playwright de la galerie (2 100 éditions) inchangés.

### Étape 4 — Export PDF

1. **Préparation parallèle des images**, portée du desktop (`gatherer.py` : `_prepare_pdf_image`, `_register_pdf_image`, `PDF_IMAGE_WORKERS`). Le décodage PNG et `zlib.compress` libèrent le verrou de l’interpréteur : plusieurs images sont traitées à la fois, enregistrées dans le même ordre, avec les mêmes octets. Le desktop a mesuré 9,8 s → 3,3 à 4,0 s pour 100 cartes.
2. **Un seul décodage par image.** `pdf_export.py::_image_source` appelle `getexif()`, qui décode tout le PNG avant que ReportLab ne le décode à nouveau. Utiliser l’orientation mémorisée à l’étape 3.
3. **Mémoire.** Libérer chaque flux d’image une fois écrit dans le fichier (classe `WrittenOnceImageXObject` du desktop, −29 % de mémoire mesurés).
4. **Annulation et progression** conservées page par page.

Écarté volontairement : baisser le niveau de compression Flate (PDF plus gros et références du desktop invalidées), insérer les PNG sans décodage (impossible avec le canal alpha des images Scryfall), recompresser en JPEG (perte de qualité).

**Fin de l’étape.** `tests/test_desktop_pdf_parity.py`, `tests/test_pdf_export.py` et les empreintes PDF passent sans régénération. Export de 100 cartes ≤ 4 s.

### Étape 5 — Interface et validation finale

1. **Suivi incrémental côté React.** Ajouter les nouvelles cartes à l’état au lieu de remplacer tout le deck : seules les nouvelles tuiles sont dessinées. Charger les candidates à l’ouverture de la fenêtre d’édition.
2. **Emplacements immédiats.** Dès la decklist lue, afficher une tuile par ligne avec son nom, remplie quand la carte est prête. L’utilisateur voit tout de suite la taille du deck et l’avancement.
3. **Images.** Ajouter `decoding="async"` aux vignettes. Vérifier la fluidité du défilement avec de vrais visuels (les mesures du plan 05 utilisaient des images de 1 pixel).
4. **Validation finale.** Refaire la mesure réelle de l’étape 0 sur deux decks publics neufs, desktop puis web. Comparer édition par édition les choix et les empreintes des originaux. Comparer les PDF. Mettre à jour [`docs/validation-plan-05.md`](../docs/validation-plan-05.md) et la [matrice de parité](../docs/parite-desktop.md) avec les valeurs mesurées, les conditions de mesure et ce qui n’a pas été testé.

## Gains attendus par étape

| Étape | Effet principal | Nature |
|---|---|---|
| 1 | −20 s et plus de calcul local par deck, suivi 100 fois plus léger | Mesuré hors ligne |
| 2 | Préparation à froid de plusieurs minutes à ≤ 2 min, quelques secondes à chaud | Estimé, à confirmer à l’étape 0 |
| 3 | Galerie : 30 à 60 Mo de téléchargements évités par page, vignettes instantanées | Estimé |
| 4 | PDF de 9 s à 4 s ou moins | Mesuré sur le desktop |
| 5 | Affichage progressif sans redessiner la grille | À mesurer |

## Risques

- **Résultat différent en parallèle** (ordre des candidates, priorité des tokens, doublons). Couvert par le test d’équivalence de l’étape 0 et la publication ordonnée.
- **Blocage par un fournisseur.** Les cadences restent celles du desktop et sont partagées par tous les threads. Le journal compte les 429 avant et après.
- **Épinglage réseau.** La réutilisation des connexions touche une protection de sécurité. Elle fait l’objet d’une demande de fusion et d’une relecture séparées.
- **Reprise après interruption.** Le format ne change pas. Les tests existants (`test_preparation_checkpoint.py`, `test_extension_checkpoint.py`, `test_finished_drafts.py`) restent la référence et sont complétés pour l’arrêt en pleine préparation parallèle.
- **Changement de contrat** (entrées allégées, suivi incrémental). Les types TypeScript, les données simulées de `frontend/tests/fixtures.ts` et `docs/contrats.md` évoluent dans la même demande de fusion.

## Décisions à confirmer

Chaque point a une option recommandée, appliquée par défaut.

1. **Cible.** 2 minutes ou moins à froid, à égalité avec le desktop, et quelques secondes à chaud. Aller plus vite à froid demanderait de dépasser les cadences des fournisseurs, ce que ce plan exclut.
2. **Ordre d’apparition.** Recommandé : toutes les tuiles apparaissent tout de suite avec leur nom, puis se remplissent dans l’ordre du deck.
3. **Galerie d’éditions.** Recommandé : vignettes réduites de Scryfall et DPI mesuré au survol ou au choix, comme sur le desktop. L’autre option garde la mesure du DPI de toutes les éditions visibles, au prix du téléchargement de chaque original.
4. **Sécurité de l’arrêt brutal.** Recommandé : accepter de refaire au plus 1 à 2 s de travail après une coupure, en échange de la suppression du surcoût des points de reprise.

## Critères de fin

- Toutes les cibles du tableau atteintes sur le poste de référence, ou écart expliqué et accepté.
- Empreintes des originaux, des vignettes et des PDF inchangées du début à la fin, sans régénération.
- Recherche vérifiée sur Scryfall et sur Gatherer pour chaque carte, avec le fichier de meilleure qualité de chaque source, par tests et par relevé sur deck réel.
- Résultats de préparation identiques entre l’ancien et le nouveau parcours sur les jeux de test, et choix identiques sur deux decks réels comparés au desktop.
- Suite Python, Ruff, Pyright, TypeScript et Playwright réussies. Relecture indépendante de l’étape 2a.
- Rapport de mesure publié avec la machine, le réseau, les versions et les éléments non testés.
