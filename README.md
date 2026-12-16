# Phyrexian Duplicator Web App

Version web en cours de développement. Les fondations et une première API de préparation sont disponibles : import de deck, recherche des impressions et tokens, téléchargement des originaux et progression. Une interface de préparation, une bibliothèque locale et une première génération PDF A4 sont disponibles. Le projet reste en développement et n’est pas prêt pour une publication publique.

## Installation et lancement sous Windows

Cette version locale est en cours de développement. Une connexion Internet est nécessaire pour installer les outils et rechercher les cartes. Il faut Windows 10 ou 11, PowerShell, un navigateur et [App Installer (winget)](https://learn.microsoft.com/fr-fr/windows/package-manager/winget/). L'installation peut demander une autorisation administrateur.

1. Téléchargez puis extrayez le projet dans un dossier accessible en écriture. Conservez tous les fichiers ensemble.
2. Double-cliquez sur **`install.bat`** et attendez la fin de l'installation. Il vérifie ou installe `uv`, Python 3.13, Node.js 24 ou ultérieur et pnpm 11.25.0, puis installe les dépendances verrouillées. Il peut modifier les outils installés sur l'ordinateur, notamment pnpm. Si les outils necessaires sont deja installes, winget n'est pas obligatoire. Sinon, s'il manque, installez App Installer puis relancez install.bat.
3. Double-cliquez sur **`start.bat`**. Le navigateur s'ouvre après le démarrage des deux serveurs locaux. Gardez les deux fenêtres Backend et Frontend ouvertes pendant l'utilisation ; fermez-les pour arrêter l'application.
4. Pour les utilisations suivantes, double-cliquez sur `start.bat` ; relancez `install.bat` si les dépendances du projet changent.

En cas de problème, consultez `logs/install.log`, `logs/start.log`, `logs/backend.log` et `logs/frontend.log`. Les ports locaux 8000 et 5173 doivent être libres. L'adresse de l'interface est `http://localhost:5173` et l'état de l'API est disponible sur `http://127.0.0.1:8000/api/health`.

Ces scripts n'ont pas encore été validés sur un ordinateur Windows vierge : leur succès dépend notamment de winget, des autorisations, des téléchargements et de la configuration Windows. Ils lancent des serveurs de développement locaux ; ils ne constituent pas une configuration de production.

## Lancement manuel pour contribuer

Les versions Python et JavaScript résolues sont verrouillées dans `uv.lock` et `frontend/pnpm-lock.yaml`. Depuis la racine du dépôt, dans deux terminaux :

```powershell
uv sync --locked
uv run uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

```powershell
pnpm --dir frontend install --frozen-lockfile
pnpm --dir frontend dev
```

Ouvre l’adresse affichée par Vite, généralement `http://localhost:5173`. Le serveur de développement relaie `/api` vers l’API locale ; `/docs` expose la documentation API générée.

## API de préparation locale

La documentation interactive est disponible sur `http://127.0.0.1:8000/docs`. Le détail des opérations et de leurs limites figure dans [docs/moteur-sources-images.md](docs/moteur-sources-images.md). Les données et images d’origine récupérées sont conservées sous `.cache/phyrexian/` par défaut ; `PHYREXIAN_CACHE_DIR` modifie cet emplacement. Une miniature est distincte de l’original, qui reste intact.

## Enregistrer et reprendre un deck

- **Préparation interrompue.** Au redémarrage du serveur, ouvrez **Travaux récupérables**. Cliquez sur **Reprendre** pour repartir du dernier point enregistré. Une carte ou des tokens en cours de chargement peuvent être retraités. Le même mécanisme couvre l’ajout de cartes à un deck.
- **Deck préparé.** Les modifications validées, les choix par exemplaire et les options d’impression sont enregistrés en arrière-plan. Avant de fermer, attendez la confirmation de sauvegarde. Après redémarrage du serveur, retrouvez les brouillons dans **Travaux récupérables → Decks préparés**. Une modification encore en cours peut être perdue.
- **Copie portable.** Enregistrez le deck en bibliothèque puis téléchargez son ZIP pour conserver une copie indépendante du PC. Les originaux référencés y sont inclus. La bibliothèque et les reprises se trouvent dans `.data/phyrexian/` par défaut, séparément du cache. La variable `PHYREXIAN_DECK_DIR` permet de changer cet emplacement.
- **Import Windows.** Placez le JSON d’un deck desktop préparé à la racine d’un ZIP avec son éventuel dossier `<nom>_assets/`. Les originaux distants seront récupérés. Les cartes personnalisées à deux faces conservent leurs deux images. Pour une préparation interrompue, ouvrez le deck importé avec **Reprendre**. La source est relue et les choix sont réappliqués. Si le lien a changé ou si un choix est ambigu, la reprise peut être refusée. Gardez le ZIP d’origine.
- **Couverture et cache.** Le nom et le visuel du commandant sont proposés par défaut. Sans commandant, choisissez la couverture parmi les cartes disponibles. Dans **Gestion des decks**, **Gérer le cache des images** indique la taille récupérable et demande confirmation avant le nettoyage. Les sauvegardes, personnalisations et PDF sont conservés.

Les PDF sont téléchargeables depuis l’interface et stockés temporairement dans le cache. L’API locale ne demande aucune authentification. Ne l’exposez pas sur Internet.

L'étude des versions et des pistes de performance est disponible dans [docs/etude-dependances-2026-12-16.md](docs/etude-dependances-2026-12-16.md).

## Vérifications

```powershell
uv run ruff check .
uv run pyright
uv run pytest
pnpm --dir frontend typecheck
pnpm --dir frontend build
pnpm --dir frontend exec playwright install chromium
pnpm --dir frontend test
```

Les [mesures de préparation](docs/validation-plan-06.md) et le [registre de parité avec Windows](docs/validation-plan-07.md) détaillent les essais sur des decks réels, la fidélité des PDF et les limites encore ouvertes.

Le [bilan des cinq plans et les mesures de performance](docs/validation-plan-05.md) distinguent les vérifications réalisées des essais encore nécessaires. Les plans détaillés sont dans `plans/`. Les documents `docs/parite-desktop.md`, `docs/contrats.md`, `docs/architecture-fondations.md`, `docs/recherche-ui-ux.md` et `docs/outils-agents.md` précisent les comportements à reprendre, les contrats et les recherches. Les agents et skills sous `.codex/` et `.agents/` sont facultatifs pour contribuer.

La stratégie de stockage de production, l’hébergement et les droits des images restent à définir avant une publication publique. Le moteur PDF utilise les originaux sélectionnés et reprend les dimensions desktop ; imprimer à 100 % et retourner sur le bord long pour le recto verso. L’alignement physique dépend de l’imprimante et n’a pas encore été vérifié sur papier.

Projet Windows de référence : https://github.com/Nokmatt/Phyrexian-Duplicator
