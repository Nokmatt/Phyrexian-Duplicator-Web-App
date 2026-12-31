# 41. Toutes les éditions, chez Scryfall et chez Gatherer, dès la préparation

## Objectif

« Préparer les visuels » cherche toutes les éditions françaises et anglaises de chaque carte, toujours dans les deux sources. Le deck s'affiche vite, la recherche complète continue derrière.

## Exigences

- E1: Quand Scryfall a donné une image par carte, les cartes s'affichent et le deck est utilisable. La recherche des éditions commence aussitôt, sans rien demander à la personne.
- E2: Pour chaque carte du deck, toutes les pages de Scryfall et toutes les pages de Gatherer, en français et en anglais, sont lues. Aucune carte n'est écartée : ni une extension écrite, ni un nom alternatif, ni un terrain de base.
- E3: Les éditions trouvées servent à la galerie : une carte déjà cherchée s'ouvre complète, sans nouvelle requête.
- E4: Une carte ouverte dans la galerie passe avant les autres. La préparation et la galerie partagent la même recherche, jamais deux fois la même.
- E5: Une carte dont l'image n'est pas en français prend l'édition française la plus récente des deux sources. Une carte introuvable chez Scryfall prend l'édition de Gatherer, en français d'abord, et quitte la liste des cartes absentes.
- E6: Ne sont jamais remplacées : une ligne avec une extension écrite, une carte trouvée par son nom alternatif, une carte que la personne a changée elle-même.
- E7: Une `LoadingBar` donne le pourcentage, le temps passé et l'étape : « Éditions · carte 3 sur 100 · Sol Ring · Gatherer, page 2 sur 3 ». Elle finit à 100 % quand tout est lu.
- E8: Une panne n'arrête pas le reste. À la fin, une phrase dit combien de cartes sont incomplètes et chez quelle source, avec « Réessayer » qui ne relance que celles-là. Une carte absente de Gatherer n'est pas une panne.
- E9: Une nouvelle préparation, ou l'ouverture d'un autre deck, arrête la recherche. Les cartes déjà lues restent en mémoire.
- E10: Débit : au plus une requête toutes les 550 ms vers Scryfall pour tout le site, galerie comprise, et une seule à la fois vers Gatherer. Les deux sources avancent en parallèle.
- E11: Sans l'aide locale, Scryfall est lu en entier et une phrase dit que Gatherer n'est pas disponible.
- E12: Une carte écrite deux fois n'est cherchée qu'une fois.
- E13: Un nom à accents (« Lim-Dûl's Vault », « Juzám Djinn ») n'a pas de page d'éditions chez Gatherer, mais sa recherche rend une édition. Quand `/prints/` répond 404, l'aide lit `/search?searchTerm=<première face du nom>&cardPrints=true`, avec le même lecteur, et ne garde que les cartes dont `oracleName` est ce nom. Rien trouvé : la carte est absente de Gatherer.
- E14: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Deux moitiés

- 41a, sans écran : `src/app/printings-queue.ts` (à créer), `src/adapters/scryfall.ts` (délai commun, `flavor` dans les résultats de `findCards`), `tests/printings-queue.test.ts`, `tests/scryfall.test.ts`. Et, pour E13, `aide/server.ts`, `src/adapters/gatherer.ts`, `tests/aide.test.ts`. Couvre E2, E4, E8, E10, E12 et E13.
- 41b, à l'écran : `src/app/deck-store.ts`, `src/ui/DuplicatorPage.tsx`, `src/ui/PrintingGallery.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/duplicator.spec.ts`, `e2e/gallery.spec.ts`. Couvre le reste.

Ne pas toucher : le PDF. Dans `aide/server.ts`, deux changements permis : la recherche par nom de E13, avec un paramètre `nom` de 200 caractères au plus, et garder 3 000 pages en mémoire au lieu de 200, car un deck de 100 cartes en demande plus de 200.

## Décisions déjà prises

- La file garde l'ordre du deck, sauf que les cartes sans image française passent d'abord et que la carte ouverte dans la galerie passe devant.
- La file reçoit la fonction de recherche des deux sources écrite pour le ticket 33 et range chaque liste complète dans `printings-cache.ts`.
- La recherche des éditions a son propre état. `status` vaut déjà « ready » : le PDF n'attend pas.
- L'enregistrement suit la voie habituelle, une fois par carte remplacée. Les listes d'éditions ne sont pas enregistrées avec le deck.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : trois cartes, dont une sans français chez Scryfall ; les trois listes contiennent les deux sources, la galerie s'ouvre sans requête.
2. Limite : extension écrite, nom alternatif, carte changée à la main pendant la recherche, doublon, terrain de base à plusieurs pages, aide absente.
3. Erreur : panne de Gatherer sur une carte, puis « Réessayer » ; carte absente (404).
4. Vrai deck de 100 cartes sur le site d'essai : durée totale notée, cartes visibles dès la fin de la première étape, page fluide pendant la recherche.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, durée du deck de 100 cartes, et ce qui n'a pas pu être vérifié.
