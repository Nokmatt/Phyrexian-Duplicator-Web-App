# Étude des dépendances — 16 décembre 2026

## Périmètre et méthode

Lecture de `pyproject.toml`, `uv.lock`, `frontend/package.json`, `frontend/pnpm-lock.yaml`, des lanceurs et des usages du code. Les versions « actuelles » ci-dessous sont celles verrouillées par le projet, pas nécessairement celles de l'environnement effectivement installé. Les versions publiées ont été comparées aux registres et documentations officielles le 16 décembre 2026. Elles peuvent évoluer ; les pages mises en cache peuvent aussi être en retard. Aucun paquet n'a été mis à jour pour cette étude.

La comparaison ci-dessous couvre toutes les dépendances directes déclarées ainsi que les outils principaux. Elle ne constitue pas un inventaire de la dernière version de chaque dépendance transitive ni un audit de sécurité exhaustif : les requêtes directes aux registres depuis la machine étaient bloquées, et aucun audit automatisé complet n'a été exécuté dans cette session. Une absence d'avis dans un registre ne prouverait pas l'absence de vulnérabilité.

## Décisions prioritaires

1. **ReportLab 5.1.3 : évaluation prioritaire pour la sécurité**, pas pour un gain de vitesse supposé. Le projet verrouille 4.5.1 et interdit la branche 5. Les notes officielles documentent des durcissements en 5.0, et des corrections de sécurité en 5.1 et 5.1.3. Leur exploitation par l'application n'a pas été démontrée. Faire un essai isolé, sans toucher aux données de l'utilisateur, avant d'augmenter la contrainte et de régénérer le verrouillage.
2. **FastAPI, Uvicorn, Vite et types React : maintenance ciblée**, après examen des notes et tests. Aucun gain utilisateur n'est établi pour ce projet. Vite 8.4.4 est publié ; une page npm mise en cache indiquait encore 8.4.2 : revérifier le registre au moment de la modification.
3. **Ne pas changer Python, React, pnpm ou de client HTTP dans l'unique but d'aller plus vite.** Mesurer les goulots réels d'abord ; pnpm influence l'installation, pas directement le temps d'utilisation de l'application.
4. **Préserver l'impression** : originales et recadrage inchangés, taille physique 63,5 × 88,9 mm, positions, transparence, EXIF, recto verso et choix par exemplaire. Un résultat visuellement correct à l'écran ne suffit pas à valider le PDF.

## Python — dépendances directes

| Paquet | Verrouillé | Dernière version consultée | Utilité et décision |
|---|---:|---:|---|
| FastAPI | 0.168.0 | 0.168.1 | Correctif de documentation ; aucun gain runtime démontré. Mise à jour de maintenance possible avec tests API. |
| Pillow | 13.0.0 | 13.0.0 | À jour d'après la consultation. Garder la qualité des originaux ; optimiser séparément les miniatures. |
| ReportLab | 4.5.1 | 5.1.3 | Migration majeure bloquée par `<5` ; intérêt sécurité, vérifications PDF approfondies indispensables. |
| requests | 2.34.2 | 2.34.2 | À jour d'après la consultation. L'adaptateur réseau personnalisé et la protection DNS exigent des tests après changement de requests ou urllib3. |
| Uvicorn | 0.56.0 | 0.57.0 | Évolution de l'arrêt du serveur, utile surtout derrière des répartiteurs de charge ; pas de gain local prouvé. |
| httpx2 | 2.18.1 | 2.18.1 | Développement/tests ; à jour d'après la consultation. Ne justifie pas le remplacement de requests. |
| pytest | 9.2.0 | 9.2.0 | Tests ; pas d'impact direct sur la rapidité de l'application. |
| Ruff | 0.17.7 | 0.17.7 | Qualité du code ; pas d'impact direct sur l'utilisateur. |
| Pyright | 1.1.414 | 1.1.414 | Typage ; pas d'impact direct sur l'utilisateur. |
| pypdf | 6.21.4 | 7.4.0 | Dépendance de test, bloquée par `<7` ; migration majeure à valider, aucun gain attendu sur la génération utilisateur. |
| pypdfium2 | 5.15.2 | 5.15.2 | Tests/rendu PDF ; garder pour les comparaisons de rendu. |

## Frontend — dépendances directes

| Paquet | Verrouillé | Dernière version consultée | Utilité et décision |
|---|---:|---:|---|
| react | 19.3.1 | 19.3.1 | Pas de mise à jour identifiée ; profiler les rendus avant une optimisation. |
| react-dom | 19.3.1 | 19.3.1 | Garder aligné avec React. |
| vite | 8.4.2 | 8.4.4 | Correctifs à examiner ; impact d'abord sur le serveur et le build, pas de gain utilisateur établi. |
| @vitejs/plugin-react | 6.3.1 | 6.3.1 | Pas de changement identifié. |
| typescript | 7.0.2 | 7.0.2 | Vérification et compilation ; pas de gain d'exécution par la version seule. |
| @types/react | 19.3.3 | 19.3.4 | Typage uniquement ; vérifier `typecheck`. |
| @types/react-dom | 19.3.0 | 19.3.0 | Typage uniquement ; pas de changement identifié. |
| @playwright/test | 1.66.0 | 1.66.0 | Tests navigateur ; pas de gain d'exécution utilisateur. |
| @axe-core/playwright | 4.14.1 | 4.14.1 | Tests d'accessibilité ; pas de changement identifié. |

## Environnement et installateur

- **Python** : le projet cible 3.13 à 3.15 ; `.python-version` sélectionne 3.13. Une migration de l'interpréteur doit couvrir Windows, dépendances natives, PDF et tests ; aucun gain sur ce projet n'a été mesuré dans cette session.
- **Node.js** : le script accepte 24 ou plus et installe la version LTS via winget si nécessaire. Les branches 24 et 26 figurent en LTS dans le calendrier officiel. Ne pas exiger une version précise non testée.
- **pnpm** : le projet et l'installateur demandent 11.25.0 ; 12.29.0 est publié. Essayer une migration à part, avec fichier verrouillé, Windows et CI, en synchronisant les versions configurées. Le bénéfice éventuel concerne principalement installation et maintenance.
- Les scripts d'installation existants sont `.bat` et `.ps1` ; aucun `install.py` ni `start.py` n'a été retrouvé dans le dépôt. Leur fonctionnement sur une machine Windows vierge n'a pas été testé ici.

## Pistes d'optimisation à mesurer, sans perte d'originaux

- Génération des miniatures : comparer PNG sans perte à compression réduite, puis décodage adapté et redimensionnement avant conversion si compatible avec EXIF, transparence et couleurs. Les miniatures ne doivent jamais remplacer les images originales utilisées pour l'impression.
- Cache des miniatures : vérifier d'abord que l'identifiant correspond à un contenu immuable, puis étudier cache navigateur/disque, invalidation et limites de stockage.
- Interface : mesurer profil de rendu, mémoire, p95 du défilement et latence des filtres avec 100 et 250 cartes et une galerie d'environ 2 000 éditions. React Compiler est une piste optionnelle, pas une amélioration garantie.
- PDF : la note de passation attribue un gain à la désactivation d'ASCII85 et à des essais ReportLab 5 sous Linux synthétique. Ces mesures n'ont pas été reproduites ici : vérifier avec de vrais decks sous Windows, observer la taille, le temps, les originaux intégrés et le rendu imprimé. Le réglage global existant doit aussi être évalué pour ses effets dans le processus.

## Protocole avant adoption

1. Établir une base sur le même PC Windows : versions exactes, caches froids/chauds, deck et sélection identiques, nombre d'itérations, médiane et p95 ; chronométrer installation, préparation, ouverture des galeries et export.
2. Tester une famille de dépendances à la fois dans un environnement isolé ; mettre à jour les contraintes et verrouillages ensemble ; vérifier les dépendances transitives et les avis de sécurité avec un outil adapté.
3. Exécuter lint, typage, tests Python et navigateur, installation propre et lancement. Comparer les PDF : dimensions A4 et cartes, nombre/ordre de pages, alignement verso, images et résolutions, orientation EXIF, transparence, images personnalisées, exemplaires et tokens ; comparer les rendus, puis imprimer à 100 % et vérifier physiquement.
4. N'annoncer un gain que si les conditions et résultats sont reproductibles ; annuler une migration si elle dégrade une fonctionnalité, la sécurité ou la qualité.

## Sources principales

Consultées le 16 décembre 2026 :

- [ReportLab 5.0, 18 juin 2026](https://docs.reportlab.com/releases/notes/whats-new-50/) ; [5.1, octobre 2026](https://docs.reportlab.com/releases/notes/whats-new-51/) ; [5.1.3, 1er décembre 2026](https://docs.reportlab.com/releases/notes/whats-new-513/).
- [FastAPI 0.168.1, 14 décembre 2026](https://fastapi.tiangolo.com/release-notes/#01681-2026-12-14) ; [versions Uvicorn](https://pypi.org/project/uvicorn/).
- [Versions pypdf](https://pypi.org/project/pypdf/) ; [versions ReportLab](https://pypi.org/project/reportlab/).
- [Registre npm Vite](https://www.npmjs.com/package/vite), [React](https://registry.npmjs.org/react/latest), [TypeScript](https://registry.npmjs.org/typescript/latest) et [pnpm](https://registry.npmjs.org/pnpm/latest).
- [Calendrier officiel Node.js](https://nodejs.org/en/about/previous-releases) ; [structure et verrouillage uv](https://docs.astral.sh/uv/concepts/projects/layout/).
- [React Compiler et adoption progressive](https://react.dev/learn/react-compiler/incremental-adoption) ; [outil Windows winget](https://learn.microsoft.com/en-us/windows/package-manager/winget/).

## Mise à jour et validation effectuées

Les recommandations ont ensuite été appliquées : FastAPI 0.168.1, Uvicorn 0.57.0, ReportLab 5.1.3, pypdf 7.4.0, Vite 8.4.4 et @types/react 19.3.4. Python, Pillow, React, requests et pnpm restent inchangés. Les tests Python complets passent avant et après : 123 réussis. Après mise à jour : Ruff et Pyright passent, typage et build frontend passent, 31 tests Playwright réussissent et 8 tests de performance restent ignorés par leur configuration.

Un document de test recto verso synthétique construit avant et après avec JPEG, PNG transparent, WebP et JPEG EXIF produit des rendus raster identiques pixel par pixel ; dimensions A4, matrices des images et empreintes des fichiers originaux sont identiques. Les tests existants vérifient également les cartes de 63,5 × 88,9 mm, le recto verso et les originaux JPEG intégrés. Une installation frontend verrouillée a réussi dans un répertoire neuf en utilisant le cache pnpm existant ; cela ne constitue pas un test sur PC vierge. Aucune impression sur papier ni mesure de performance comparative n'a été effectuée pendant cette mise à jour.
