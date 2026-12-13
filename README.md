# Phyrexian Duplicator Web App

Version web en cours de développement. Les fondations et une première API de préparation sont disponibles : import de deck, recherche des impressions et tokens, téléchargement des originaux et progression. L’interface de préparation et la génération PDF sont prévues aux étapes suivantes ; la page actuelle ne représente pas encore l’application complète.

## Prérequis

Python 3.13 à 3.15, [uv](https://docs.astral.sh/uv/), Node.js 24 et [pnpm 11.25.0](https://pnpm.io/installation). Les versions Python et JavaScript résolues sont verrouillées dans `uv.lock` et `frontend/pnpm-lock.yaml`.

## Lancer en local

Depuis la racine du dépôt, dans deux terminaux :

```powershell
uv sync --locked
uv run uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

```powershell
pnpm --dir frontend install --frozen-lockfile
pnpm --dir frontend dev
```

Ouvre l’adresse affichée par Vite, généralement `http://localhost:5173`. Le serveur de développement relaie `/api` vers l’API locale. `http://127.0.0.1:8000/api/health` vérifie le service ; `/docs` expose la documentation API générée. Le serveur local n’est pas une configuration de production.

## API de préparation locale

La documentation interactive est disponible sur `http://127.0.0.1:8000/docs`. Le détail des opérations et de leurs limites figure dans [docs/moteur-sources-images.md](docs/moteur-sources-images.md). Les données et images d’origine récupérées sont conservées sous `.cache/phyrexian/` par défaut ; `PHYREXIAN_CACHE_DIR` modifie cet emplacement. Une miniature est distincte de l’original, qui reste intact.

La progression est consultable pendant le travail. Les préparations et leurs choix sont actuellement conservés en mémoire : la reprise d’une opération reste possible seulement tant que le serveur fonctionne. L’enregistrement durable d’un deck et l’export PDF relèvent du plan 04. L’API est destinée au développement local, sans authentification : ne pas l’exposer sur Internet en l’état.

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

Le dépôt conserve les cinq étapes dans `plans/`. Les documents `docs/parite-desktop.md`, `docs/contrats.md`, `docs/architecture-fondations.md`, `docs/recherche-ui-ux.md` et `docs/outils-agents.md` précisent les comportements à reprendre, les contrats et les recherches. Les agents et skills sous `.codex/` et `.agents/` sont facultatifs pour contribuer.

La stratégie de stockage de production, l’hébergement et les droits des images restent à définir avant une publication publique. Le moteur d’impression desktop sert de référence, avec ses dimensions et les originaux sélectionnés ; il n’est pas encore intégré ici.

Projet Windows de référence : https://github.com/Nokmatt/Phyrexian-Duplicator
