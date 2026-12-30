# 14. Respecter l'édition demandée et préférer le français

## Objectif

La carte affichée est celle demandée, en français quand il existe.

## Exigences

- E1: Une ligne avec extension et numéro donne ce tirage exact.
- E2: Deux lignes de la même carte avec deux éditions donnent deux images différentes.
- E3: Sans édition écrite, la version française est prise si elle a une vraie image, sinon l'anglaise.
- E4: Si l'édition demandée n'existe pas, la carte est trouvée par son nom et l'écran le dit.
- E5: Au plus 2 requêtes par seconde. Une nouvelle liste arrête la recherche en cours.
- E6: `pnpm check` réussit. Aucun test existant n'est retiré ni affaibli, sauf ceux nommés ici.

## Fichiers

À créer ou modifier : `src/adapters/scryfall.ts`, `src/app/deck-store.ts`, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `tests/scryfall.test.ts`, `e2e/duplicator.spec.ts`.
Ne pas toucher : le PDF et la lecture de la liste.

## Décisions déjà prises

- `findCards` reçoit des demandes `{ name, set?, number? }` et rend un résultat par demande, dans l'ordre.
- `POST /cards/collection` accepte `{ set, collector_number }` ou `{ name }`, 75 au plus par envoi.
- Français : `GET /cards/search?unique=prints&include_multilingual=true` avec plusieurs `oracle_id` réunis par `or` et `lang:fr`, par petits groupes pour limiter les requêtes. Suivre `next_page`.
- Refuser une image dont `image_status` vaut `missing` ou `placeholder`. Écarter les tirages seulement numériques (`digital`).
- Une version française d'une autre édition ne remplace jamais une édition demandée.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : deux éditions de Sol Ring → deux tirages.
2. Limite : 100 cartes différentes → nombre de requêtes annoncé et vérifié.
3. Partiel : édition inconnue → carte trouvée par son nom, avec un message.
4. Français : image absente → version anglaise.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
