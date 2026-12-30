# 13. Lire les listes exportées par Moxfield et Archidekt

## Objectif

Une liste copiée depuis un site de decks est comprise, avec l'édition demandée.

## Exigences

- E1: Les fins de ligne ci-dessous sont séparées du nom, et l'édition est gardée.
- E2: Quantité 0 : la carte est lue avec la quantité 0, ce n'est plus une erreur.
- E3: Toutes les sections ci-dessous sont reconnues.
- E4: Une ligne non comprise est signalée, jamais perdue.
- E5: `pnpm check` réussit. Aucun test existant n'est retiré ni affaibli, sauf ceux nommés ici.

## Fichiers

À créer ou modifier : `src/domain/decklist.ts`, `tests/decklist.test.ts`.
Ne pas toucher : les écrans et le réseau.

## Décisions déjà prises

- `DeckLine` gagne `set?: string` (en minuscules) et `number?: string`, présents seulement s'ils sont écrits.
- `DeckSection` gagne `companion`, `maybeboard` et `tokens`.
- Édition : `(CMM) 123`, `(C21) C21-263`, `(PLST) 196a`, `(SLD) 1★`, `[CMM]`. Le numéro est un texte, jamais un nombre.
- Marques retirées du nom : `*F*`, `*E*`, `*Foil*`, `*Etched*`, catégories Archidekt `[Ramp]` ou `[Commander{top}]` après l'édition, couleur `^Have,#37d67a^`.
- Sections, avec ou sans `:`, crochets, `//` ou nombre entre parenthèses, au singulier et au pluriel : Commander, Commandant, Deck, Main, Mainboard, Companion, Compagnon, Sideboard, Réserve, Maybeboard, Tokens, Jetons. `// Commander` change donc de section ; `// une note` reste un commentaire.
- `+2 Mace` et `1996 World Champion` sont des noms entiers. `-3 Zut`, `1.5 Island` et `501 Island` restent refusés.
- Test à changer : « quantity limits », pour la quantité 0 seulement.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : une liste Moxfield et une liste Archidekt de 6 lignes → noms, éditions et sections exacts.
2. Limite : quantités 0, 1, 500, 501 ; numéro avec lettre, tiret et étoile.
3. Erreur : négatif, fraction, nom absent.
4. Les noms `Delver of Secrets // Insectile Aberration` et `Borrowing 100,000 Arrows` restent entiers.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
