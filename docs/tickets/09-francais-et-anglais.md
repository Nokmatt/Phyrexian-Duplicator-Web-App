# 09. Passer du français à l'anglais

## Objectif

Changer la langue du site sans recharger ni perdre sa liste.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Aucun texte affiché n'est écrit en dur dans un composant.
- E3: Une clé manquante dans `en.ts` fait échouer `pnpm typecheck`.
- E4: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/i18n/en.ts`, `src/i18n/setup.ts`, les composants qui affichent du texte, `playwright.config.ts`, `e2e/language.spec.ts`.
Ne pas toucher : Les noms de cartes : ils viennent de Scryfall et ne sont pas traduits.

## Décisions déjà prises

- `src/i18n/en.ts` : mêmes clés que `fr.ts`, vérifiées par TypeScript avec `Record<keyof typeof fr, string>`.
- `src/i18n/setup.ts` : Lingui, avec `i18n.loadAndActivate({ locale, messages })`. Charger chaque langue par `import()` pour n'envoyer que la langue utile. Pas de macro ni d'outil Lingui.
- Afficher les textes par leur clé avec `useLingui()` de `@lingui/react` et `i18n._(clé, valeurs)`.
- Sélecteur de langue dans l'en-tête. Au premier passage : langue du navigateur si c'est `fr` ou `en`, sinon anglais. Choix gardé dans `localStorage`.
- Mettre à jour l'attribut `lang` de la page.
- Régler `locale: "fr-FR"` dans `playwright.config.ts` pour garder les anciens tests en français.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : passer en anglais → boutons traduits, liste conservée, `lang="en"`.
2. Limite : navigateur en japonais → anglais.
3. Nombres : 1 carte et 2 cartes → singulier et pluriel corrects dans les deux langues.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
