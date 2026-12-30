# 20. Titres d'onglet et page d'erreur

## Objectif

Chaque page a son titre, et une panne affiche un message clair dans la bonne langue.

## Exigences

- E1: Le titre de l'onglet suit la page et la langue : « Mes decks · Phyrexian Foundry ».
- E2: Si une page ne se charge pas, un message traduit et un bouton « Réessayer » s'affichent, avec l'en-tête et le pied de page. Jamais « Something went wrong! ».
- E3: Les pages Confidentialité et Cookies disent, dans les deux langues, que les decks, la langue et le thème sont gardés dans le navigateur, et comment les effacer.
- E4: Le style du bandeau légal est dans une feuille de style.
- E5: Le test au clavier ouvre les sept liens légaux avec Tab et Entrée, sans `.focus()`.
- E6: `pnpm check` réussit. Les tests déjà présents ne sont ni retirés ni affaiblis.

## Fichiers

À modifier : `src/app/router.tsx`, `src/app/Layout.tsx`, `src/ui/LegalPage.tsx`, une feuille de style, `src/i18n/`, `e2e/legal.spec.ts`, `e2e/layout.spec.ts`.
Ne pas toucher : le PDF, la recherche des cartes et l'enregistrement.

## Décisions déjà prises

- `defaultErrorComponent` du routeur pour la page d'erreur.
- Une seule fonction pour le titre de l'onglet.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : titre sur chaque page, dans les deux langues.
2. Erreur : fichier d'une page légale bloqué au clic, puis débloqué et « Réessayer ».
3. Clavier : les sept liens.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
