# 38. Filtrer par type, chercher et trier dans le deck

## Objectif

Ne voir que les créatures, les terrains ou les éphémères du deck, comme dans la version Python, et retrouver une carte parmi cent.

## Première moitié, 38a : les filtres par type

- E1: Au-dessus des cartes, un bouton par type présent dans le deck, avec le nombre de cartes : « Créatures 28 », « Terrains 36 ». Un type absent du deck n'a pas de bouton.
- E2: Les boutons se cumulent : créatures et éphémères montrent les deux. Aucun bouton actif montre tout.
- E3: Dès qu'un type est actif, un bouton « Retirer les filtres de type » apparaît en premier.
- E4: Ordre des boutons : créatures, planeswalkers, batailles, éphémères, rituels, artefacts, enchantements, terrains, parenté, plans, phénomènes, machinations, conspirations, donjons, avant-garde, autres cartes.
- E5: Règle de classement : planeswalker d'abord, puis créature, puis le premier type reconnu dans l'ordre où il est imprimé. « Parenté » ne compte que s'il est seul. Pour une double face, la première face décide.
- E6: Filtrer ne change ni les quantités, ni le PDF. Les titres « Commandant », « Deck principal » et « Réserve » restent ; une section sans carte visible disparaît.
- E7: Les compteurs suivent les quantités. Un type actif dont toutes les cartes passent à 0 garde son bouton tant qu'il est actif.
- E8: Un deck enregistré avant ce ticket n'a pas de type : la recherche des éditions du ticket 41 le complète sans rien changer d'autre. D'ici là, la carte est dans « autres cartes ».
- E9: Les boutons passent à la ligne sur téléphone. Chacun dit aux lecteurs d'écran s'il est actif, et le nombre de cartes visibles est annoncé.
- E10: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

Fichiers. À créer : `src/domain/card-type.ts`, `src/ui/TypeFilters.tsx` et sa feuille de style, `tests/card-type.test.ts`. À modifier : `src/domain/card.ts`, `src/adapters/scryfall.ts`, `src/adapters/project-store.ts`, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/duplicator.spec.ts`.

## Seconde moitié, 38b : chercher et trier

- E11: Un champ « Chercher une carte » filtre les vignettes pendant la frappe, par nom anglais ou nom écrit dans la liste, sans tenir compte de la casse ni des accents. Il se combine avec les types.
- E12: Un choix d'ordre : liste, nom, type, valeur de mana. « Liste » par défaut. Par type, un titre sépare chaque groupe.
- E13: Aucun résultat : une phrase et un bouton « Effacer ».
- E14: Les commandes tiennent sur une ligne à 1 440 px, types compris si le deck en a six ou moins, et la première rangée de cartes reste visible sans défiler.

Fichiers. À créer : `src/domain/arrange.ts`, `tests/arrange.test.ts`. À modifier : les mêmes écrans.

## Décisions déjà prises

- `Card` reçoit `typeLine?: string | undefined`, lu dans `type_line` de Scryfall, toujours en anglais. Une édition choisie dans la galerie garde le type de la carte de départ s'il manque. `manaValue?: number | undefined` vient avec 38b, lu dans `cmc`.
- `src/domain/card-type.ts` : `cardGroup(typeLine: string | undefined): CardGroup`, sans React.
- Les filtres, l'ordre et la recherche ne sont pas enregistrés. Une nouvelle préparation les efface.
- Style : boutons discrets, une ligne, la couleur d'accent seulement pour un type actif. Les cartes restent ce qu'on voit d'abord.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : chaque type, cumul de deux types, retrait.
2. Limite : créature-artefact, terrain-artefact, terrain-créature, « Kindred Instant », double face, type inconnu, ancien deck.
3. Écran : 320 à 1 440 px, clavier, axe dans les deux thèmes.
4. Vrai deck de 100 cartes : la somme des boutons vaut le nombre de cartes.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
