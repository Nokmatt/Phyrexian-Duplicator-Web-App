# Architecture des fondations

> Ce document décrit l’étape 01 à sa livraison. Pour le moteur ajouté à l’étape 02 et ses limites actuelles, voir `moteur-sources-images.md`.

## Décisions du 13 décembre 2026

- **Interface** : React et TypeScript avec Vite, choisis pour une interface de travail interactive dont le calcul métier et le PDF restent côté Python. La documentation React recommande en général un framework intégré ; le choix SPA sépare ici le service Python et facilite le lancement local. Réévaluer le routage, la récupération de données et le déploiement avant la mise en production : https://react.dev/learn/build-a-react-app-from-scratch.
- **Service** : FastAPI et Pydantic pour des contrats JSON documentés, avec uvicorn en développement. Seule la route `GET /api/health` est implémentée à cette étape. La documentation interactive générée est disponible en local sous `/docs`.
- **Contrats** : les modèles de `backend/app/contracts.py` sont un noyau typé, pas le format final d’import desktop, ni une API de préparation. `docs/contrats.md` consigne les capacités à ajouter et les invariants. Ne pas faire dépendre la sortie PDF d’une miniature.
- **Dépendances et tests** : Python 3.13 à 3.15 et `uv.lock` ; Node 24, pnpm 11.25.0 et `frontend/pnpm-lock.yaml`. Ruff, Pyright, pytest, TypeScript, Playwright et axe sont disponibles. La CI reproduit les contrôles en ligne de commande et installe Chromium.
- **Sécurité** : le serveur de développement n’est pas destiné à une exposition publique. Le stockage, l’authentification, les restrictions de sources, CORS et les droits des images restent à définir et vérifier avant déploiement.

## Vérification de cette étape

Une installation isolée sous Windows a exécuté `uv sync --locked`, Ruff, Pyright, pytest, l’installation pnpm verrouillée, TypeScript, le build et Playwright/axe. Le navigateur installé et les caches de paquets de la machine étaient disponibles ; il ne s’agissait pas d’une machine vierge ni d’un test de CI GitHub. Les services de développement ont également répondu sur des ports locaux temporaires. Aucun import de deck, service de cartes ni export PDF web n’est encore implémenté.

Les définitions des agents et skills sous `.codex/` et `.agents/` sont fournies au projet ; leur découverte par un client dépend de sa prise en charge et peut nécessiter un nouveau démarrage ou l’ouverture du dépôt comme projet de confiance. Elles ont été validées syntaxiquement, sans test de déclenchement dans une nouvelle session.
