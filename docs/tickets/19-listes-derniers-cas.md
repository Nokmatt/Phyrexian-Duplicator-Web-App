# 19. Listes : derniers cas et cartes hors deck

## Objectif

Une vraie liste exportée est comprise sans surprise, et les cartes hors deck ne s'impriment pas par erreur.

## Exigences

- E1: `2 X Island` et `2 x Island` donnent 2 Island.
- E2: L'en-tête d'Arena, `About` suivi de `Name …` au début du texte, est ignoré.
- E3: Sont séparés du nom : `(CMM) 123†`, `(CMM) 123Φ`, `[CMM] 123`, `(cmm)` sans numéro, `(Foil)` en fin de ligne. `SB: 1 Duress` va dans la réserve.
- E4: Un texte de plus de 1 000 000 caractères, ou une ligne de plus de 500, est refusé avec un message qui donne la limite. Une ligne de 100 000 espaces est traitée en moins de 0,1 s.
- E5: Réserve, Maybeboard et jetons sont affichés à part, avec une case « Imprimer aussi » par groupe. Au départ, seuls les jetons écrits dans la liste sont cochés. Compteurs et PDF suivent la case.
- E6: `pnpm check` réussit. Les tests déjà présents ne sont ni retirés ni affaiblis.

## Fichiers

À modifier : `src/domain/decklist.ts`, `src/app/deck-store.ts`, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `tests/decklist.test.ts`, `e2e/duplicator.spec.ts`.
Ne pas toucher : le PDF et la recherche des cartes.

## Décisions déjà prises

- Commandant, compagnon et deck principal forment le deck : toujours imprimés, sans case.
- Le choix des cases est enregistré avec le deck, comme les quantités.
- Couper la ligne avant d'appliquer les expressions régulières, pour garder un temps borné.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : une liste avec réserve et jetons → seuls le deck et les jetons sont dans le PDF, puis cocher la réserve.
2. Limite : ligne de 500 et 501 caractères ; 100 000 espaces.
3. Erreur : texte trop long → message avec la limite.
4. Rechargement : les cases gardent leur état.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
