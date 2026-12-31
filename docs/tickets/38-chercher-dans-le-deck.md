# 38. Chercher et trier dans le deck

## Objectif

Retrouver une carte parmi cent, et regrouper le deck par type de carte.

## Exigences

- E1: Un champ « Chercher une carte » filtre les vignettes pendant la frappe, par nom anglais ou nom écrit dans la liste, sans tenir compte de la casse ni des accents.
- E2: Un choix d'ordre : liste, nom, type, valeur de mana. « Liste » par défaut.
- E3: Par type, des titres séparent créatures, planeswalkers, batailles, éphémères, rituels, artefacts, enchantements, terrains et autres. Une créature-artefact est une créature. Un terrain est toujours un terrain.
- E4: Chercher ou trier ne change ni les quantités ni le PDF.
- E5: Aucun résultat : une phrase et un bouton « Effacer ». Le nombre trouvé est annoncé aux lecteurs d'écran.
- E6: Une carte d'un ancien deck, sans type connu, va dans « autres ».
- E7: Les commandes tiennent sur une ligne à 1 440 px et la première rangée de cartes reste visible sans défiler.
- E8: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `src/domain/arrange.ts`, `tests/arrange.test.ts`.
À modifier : `src/domain/card.ts`, `src/adapters/scryfall.ts`, `src/adapters/project-store.ts`, `src/ui/DuplicatorPage.tsx` et sa feuille de style, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/duplicator.spec.ts`.

## Décisions déjà prises

- `Card` reçoit `typeLine?: string | undefined` et `manaValue?: number | undefined`, lus dans `type_line` et `cmc` de Scryfall. Pour une double face, la première face décide du type.
- `src/domain/arrange.ts` : `cardGroup(typeLine: string | undefined): CardGroup` et une fonction de tri pure. Le tri garde l'ordre de la liste entre cartes égales.
- L'ordre choisi et la recherche ne sont pas enregistrés.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : chaque type, chaque ordre.
2. Limite : créature-artefact, terrain-créature, double face, type inconnu, accents.
3. Écran : chercher, trier, effacer, clavier, 320 à 1 440 px, axe.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
