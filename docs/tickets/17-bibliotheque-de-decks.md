# 17. Retrouver ses decks

## Objectif

Garder plusieurs decks et les rouvrir.

## Exigences

- E1: Enregistrer sous un nom, proposé d'après le commandant s'il est connu.
- E2: Une page « Mes decks » liste les decks avec nom et date : ouvrir, renommer, dupliquer, supprimer avec confirmation.
- E3: Un deck illisible est montré sans empêcher d'ouvrir les autres.
- E4: Exporter un deck dans un fichier, puis l'importer, redonne le même deck.
- E5: `pnpm check` réussit. Aucun test existant n'est retiré ni affaibli, sauf ceux nommés ici.

## Fichiers

À créer ou modifier : `src/adapters/project-store.ts`, `src/domain/project.ts`, `src/ui/LibraryPage.tsx`, `src/app/router.tsx`, `src/app/Layout.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/library.spec.ts`.
Ne pas toucher : le PDF et la recherche des cartes.

## Décisions déjà prises

- Dépend du ticket 16.
- Un nom déjà pris demande confirmation. Ne jamais inventer un commandant à partir de la première carte.
- Fichier d'export : JSON versionné, 1 000 000 caractères au plus, limite vérifiée avant lecture et affichée en cas de refus.
- Tout fichier importé est validé avec Valibot. Ses textes sont affichés comme du texte.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : deux decks enregistrés, fermés, rouverts sans mélange.
2. Limite : nom très long, même nom, 50 decks.
3. Erreur : fichier trop gros, abîmé ou d'une version inconnue.
4. Aller-retour : exporter puis importer → deck identique.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
