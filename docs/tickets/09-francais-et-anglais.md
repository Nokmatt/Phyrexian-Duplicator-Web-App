# 09. Passer du français à l'anglais

## Objectif

Changer la langue du site sans recharger la page ni perdre sa liste.

## Exigences

- E1: Un bouton de l'en-tête passe tous les textes du français à l'anglais, et inversement. La liste collée, les cartes affichées et le réglage de coupe restent en place.
- E2: Aucun texte affiché n'est écrit en dur dans un composant. Une clé manquante ou en trop dans `en.ts` fait échouer `pnpm typecheck`.
- E3: Au premier passage, la langue est celle du navigateur si c'est le français ou l'anglais, sinon l'anglais. Ensuite, le choix est gardé. Si le stockage est refusé, le site fonctionne quand même.
- E4: L'attribut `lang` de la page suit la langue affichée.
- E5: Seule la langue affichée est chargée à l'ouverture. L'autre arrive au premier changement.
- E6: `pnpm check` réussit. Aucun test existant n'est modifié.

## Fichiers

À créer : `src/i18n/en.ts`, `src/i18n/language.ts`, `tests/language.test.ts`, `e2e/language.spec.ts`.
À modifier : `src/i18n/fr.ts` (type seulement), `src/main.tsx`, `src/app/Layout.tsx`, `src/app/router.tsx`, `src/ui/DuplicatorPage.tsx`, `src/ui/ExportPanel.tsx`, `playwright.config.ts`.
Ne pas toucher : le texte français existant, les noms de cartes, le PDF, la lecture de la liste.

## Décisions déjà prises

- `en.ts` a la même forme que `fr.ts` : mêmes clés, et mêmes fonctions pour les nombres. Exporter de `fr.ts` un type `Texts` où chaque texte est un `string` libre, et déclarer `export const en: Texts`.
- `language.ts` : un magasin Zustand avec la langue et ses textes, une fonction pour changer de langue et une fonction `useTexts()` pour les composants. Chaque langue se charge par `import()`.
- Les composants lisent `useTexts()` pendant l'affichage. Une constante `const texts = fr.…` en haut d'un fichier ne changerait jamais de langue.
- `main.tsx` charge la langue de départ avant le premier affichage.
- Le bouton porte le nom de l'autre langue : « English » en français, « Français » en anglais.
- `src/app/theme.ts` montre comment garder un choix quand le stockage peut être refusé. Clé : `phyrexian-foundry:language`.
- `playwright.config.ts` : `locale: "fr-FR"`, pour garder les anciens tests en français.
- Ne pas utiliser Lingui, ne rien installer.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : préparer une liste, passer en anglais → textes traduits, liste et cartes gardées, `lang="en"`. Recharger → toujours en anglais.
2. Limite : navigateur en japonais → anglais. Stockage refusé → le changement marche.
3. Nombres : 1 carte et 2 cartes, dans les deux langues.
4. Clavier et accessibilité : bouton atteint au clavier, axe sans défaut en anglais, pas de défilement horizontal à 320 px.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
