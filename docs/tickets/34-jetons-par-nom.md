# 34. Trouver un jeton par son nom

## Objectif

« 3 Treasure » dans la section Jetons trouve le jeton, alors qu'il manque aujourd'hui.

## Exigences

- E1: Une ligne de la section `tokens` sans extension cherche un jeton du même nom. Le français passe devant l'anglais s'il existe.
- E2: Une ligne des autres sections n'est jamais remplacée par un jeton.
- E3: Une ligne de jeton avec extension et numéro garde le comportement actuel.
- E4: Un jeton simple (« Treasure ») passe avant un jeton double face qui contient ce nom (« Dinosaur // Treasure »).
- E5: Plusieurs jetons différents portent parfois le même nom. Le premier est pris, haute définition puis plus récent, et la galerie permet de choisir un autre.
- E6: Une requête par nom de jeton différent, jamais une par exemplaire.
- E7: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À modifier : `src/adapters/scryfall.ts`, `src/adapters/printings.ts` si la galerie en a besoin, `src/app/deck-store.ts`, `tests/scryfall.test.ts`, `e2e/duplicator.spec.ts`.
Ne pas toucher : `src/ui`, le PDF, la bibliothèque.

## Décisions déjà prises

- `CardRequest` reçoit `isToken?: boolean | undefined`. `deck-store.ts` le remplit avec `line.section === "tokens"`. Il fait partie de la clé qui regroupe les demandes.
- Recherche : `(!"<nom>") is:token (lang:fr or lang:en) -is:digital`, avec `unique=prints`, `include_multilingual=true` et `include_extras=true`.
- Scryfall n'a presque aucun jeton français : « Trésor » reste introuvable pour l'instant. Les images françaises de Wizards feront l'objet d'un autre ticket.
- Un jeton n'entre pas dans les paquets de 75 ni dans la recherche française par `oracle_id`.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : « Treasure » en section Jetons, jeton simple pris avant le double face, français pris avant l'anglais.
2. Limite : même nom en deck principal et en jeton, deux lignes du même jeton, une seule requête.
3. Erreur : jeton inconnu listé comme introuvable, panne.
4. Écran : une liste avec « Tokens » montre la vignette du jeton.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
