# 40. Importer un deck par son lien

## Objectif

Coller le lien d'un deck public Archidekt, Moxfield ou EDHREC remplit la liste, avec l'aide locale.

## Exigences

- E1: Un lien seul dans le champ de la liste est reconnu à la préparation. Le deck est lu, la liste écrite remplace le lien, puis les cartes se préparent.
- E2: Archidekt : quantités, commandant, réserve, Maybeboard et jetons. Les catégories exclues du deck vont dans Maybeboard.
- E3: EDHREC : deck moyen (`/average-decks/…`), lu directement par le navigateur, sans l'aide.
- E4: Moxfield refuse souvent la lecture automatique : une phrase dit alors comment copier la liste depuis Moxfield. Ne jamais contourner ce refus.
- E5: Sans l'aide, un lien Archidekt affiche une phrase claire. Le lien reste dans le champ.
- E6: L'aide n'accepte que `GET /aide/deck/archidekt/<numéro>` et `GET /aide/deck/moxfield/<identifiant>`, jamais une adresse complète.
- E7: Deck privé ou absent, panne, réponse mal formée : une phrase pour chaque cas, rien n'est perdu.
- E8: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `src/domain/deck-link.ts`, `src/adapters/deck-links.ts`, `tests/deck-link.test.ts`.
À modifier : `aide/server.ts`, `tests/aide.test.ts`, `src/app/deck-store.ts`, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/duplicator.spec.ts`.

## Décisions déjà prises

- Adresses : `https://archidekt.com/api/decks/<numéro>/`, `https://json.edhrec.com/pages/average-decks/<chemin>.json`, `https://api2.moxfield.com/v3/decks/all/<identifiant>`.
- Archidekt : `categories[].includedInDeck`, `categories[].isPremier` (commandant), `cards[].quantity`, `cards[].categories[0]`, `cards[].card.oracleCard.name`, `.layout` (`token`, `double_faced_token`, `emblem`), `cards[].card.edition.editioncode`, `cards[].card.collectorNumber`.
- EDHREC : `deck.commander` (noms) et `deck.cards`, groupes de listes `[nom, quantité]`.
- La liste écrite utilise les titres de section et le format déjà lus par `parseDecklist`.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : un deck par site, relu par `parseDecklist` sans perte.
2. Limite : adresses avec `www`, barre finale ou paramètres ; lien au milieu d'une liste non reconnu comme lien.
3. Erreur : absent, refusé, mal formé, aide absente.
4. Écran : lien collé, liste remplie, cartes prêtes.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
