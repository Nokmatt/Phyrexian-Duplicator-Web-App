# 15. Changer les quantités sur l'écran

## Objectif

Ajuster le nombre d'exemplaires sans retoucher la liste.

## Exigences

- E1: Chaque carte a −, + et une saisie entière de 0 à 500. Une valeur refusée garde l'ancienne.
- E2: À 0, la carte passe dans « Cartes retirées de l'impression » et se réintègre en un clic.
- E3: Compteurs et feuilles A4 suivent aussitôt.
- E4: L'export est impossible seulement si toutes les cartes sont à 0, avec un message clair.
- E5: `pnpm check` réussit. Aucun test existant n'est retiré ni affaibli, sauf ceux nommés ici.

## Fichiers

À créer ou modifier : `src/domain/quantity.ts`, `src/app/deck-store.ts`, `src/ui/CardTile.tsx`, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `tests/quantity.test.ts`, `e2e/quantity.spec.ts`.
Ne pas toucher : la recherche des cartes et le PDF.

## Décisions déjà prises

- Règles de quantité dans `src/domain/quantity.ts`, sans React.
- Boutons de 44 px au moins, avec le nom de la carte dans leur nom accessible. Le focus reste sur le bouton utilisé.
- Changer une quantité ne relance aucune requête et ne change pas le texte collé.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : + et − changent le total et le nombre de feuilles.
2. Limite : 0, 500, 501, texte vide, 1,5.
3. Retour : une carte réintégrée reprend sa dernière quantité non nulle.
4. Clavier, axe et 320 px.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
