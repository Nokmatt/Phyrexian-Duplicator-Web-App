# 10. Ajouter les pages légales provisoires

## Objectif

Les pages légales existent et sont accessibles partout, avec un texte provisoire honnête.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Les sept pages s'ouvrent au clavier depuis le pied de page.
- E3: Aucune donnée personnelle ni information inventée.
- E4: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/ui/LegalPage.tsx`, `src/app/router.tsx`, `src/app/Layout.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/legal.spec.ts`.
Ne pas toucher : Les autres écrans.

## Décisions déjà prises

- Pages, avec liens dans le pied de page : conditions d'utilisation, mentions légales, confidentialité, cookies et stockage local, propriété intellectuelle, crédits, contact et signalements.
- Une seule page réutilisable pour les sept, textes en français et en anglais.
- Bandeau « Texte provisoire, à compléter avant la mise en ligne » sur chacune.
- Faits exacts seulement : pas de compte, pas de serveur de traitement, noms de cartes et images demandés à Scryfall, réglages gardés dans le navigateur. Site non officiel, sans lien avec Wizards of the Coast ni Scryfall.
- Écrire « À compléter » pour l'éditeur, l'hébergeur et le contact. N'inventer aucun nom ni aucune adresse.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : ouvrir chaque lien, en français puis en anglais → bon titre et bandeau.
2. Limite : ouvrir directement l'adresse d'une page → elle s'affiche.
3. Accessibilité : axe sur une page légale.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
