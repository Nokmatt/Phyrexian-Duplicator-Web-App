# 45. Une extension pour tout le deck

## Objectif

Choisir une extension et donner à toutes les cartes du deck leur visuel de cette extension, en une fois.

## Exigences

- E1: Près de la recherche dans le deck, un bouton « Une extension pour tout le deck » ouvre le même choix d'extension que la galerie : nom, code ou numéro.
- E2: La liste ne propose que les extensions où au moins une carte du deck existe, avec le nombre de cartes concernées, la plus fournie d'abord. Elle se remplit pendant la recherche des éditions.
- E3: Seules les cartes présentes dans l'extension changent. Le français passe d'abord, puis l'anglais. À langue égale : Scryfall net, puis Gatherer, puis Scryfall flou.
- E4: Avant de changer, une phrase dit combien de cartes changent, combien restent comme elles sont, et combien de visuels choisis à la main seraient remplacés. Une case « Garder mes choix », cochée au départ, protège ces derniers.
- E5: Après, un bouton « Revenir aux visuels d'avant » remet exactement les visuels de chaque carte et de chaque exemplaire. Il disparaît à la prochaine préparation ou à l'ouverture d'un autre deck.
- E6: Toutes les copies d'une carte prennent le visuel. Le choix des faces à imprimer et les quantités ne changent pas. Les jetons ne sont pas concernés.
- E7: Les nouveaux visuels comptent comme un choix de la personne : la suite de la recherche des éditions ne les change plus.
- E8: Tant que toutes les éditions ne sont pas lues, l'écran le dit et le compte se met à jour.
- E9: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `src/domain/deck-set.ts`, `tests/deck-set.test.ts`, `src/ui/DeckSet.tsx` et sa feuille de style, `e2e/deck-set.spec.ts`.
À modifier : `src/app/deck-store.ts`, `src/ui/DuplicatorPage.tsx`, `src/ui/SetPicker.tsx` si besoin, `src/i18n/fr.ts`, `src/i18n/en.ts`.
Ne pas toucher : `src/adapters`, `src/ui/PrintingGallery.tsx`, le PDF.

## Décisions déjà prises

- Aucune requête en plus : les éditions déjà lues par `usePrintingsStore` suffisent.
- Un « choix à la main » est un visuel choisi dans la galerie depuis l'ouverture du deck, ou plusieurs visuels différents parmi les exemplaires. Une édition écrite dans la liste compte aussi, sauf si plus de la moitié des cartes en ont une : le deck vient alors d'un site, et ces éditions ne sont pas un choix. `deck-store` garde déjà `settledLines`, mais il y met toutes les cartes d'un deck rouvert : distinguer les deux cas.
- `planDeckSet(entries, printingsOf, set, { keepChosen })` est une fonction pure qui rend les changements et les comptes. L'écran et le `store` l'utilisent tous les deux.
- Le code affiché au-dessus du poids permis à l'ouverture se charge à la demande. Il reste environ 4 ko.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : trois cartes, dont une absente de l'extension.
2. Limite : exemplaires différents, carte à double face, français absent, deck rouvert.
3. Erreur : recherche des éditions en cours ou en panne.
4. Écran : clavier, 320 px, retour aux visuels d'avant.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
