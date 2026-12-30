# 18. Corriger quatre défauts du changement de langue

## Objectif

Le changement de langue reste juste et sûr, même quand le réseau échoue.

## Exigences

- E1: En anglais, zéro prend le pluriel : « 0 images of 1 ». En français, rien ne change.
- E2: La langue devinée au premier passage n'est pas enregistrée. Seul un clic sur le bouton enregistre un choix.
- E3: Si le fichier de l'autre langue ne se charge pas, la langue actuelle reste affichée, un message court le dit, et un nouvel essai est possible. Aucune erreur non traitée.
- E4: Si le fichier de langue ne se charge pas au démarrage, l'autre langue est essayée. Si les deux échouent, la page affiche une phrase bilingue au lieu de rester vide.
- E5: Le test au clavier atteint le bouton avec la touche Tab, sans `.focus()`.
- E6: Le test de changement de langue vérifie que le réglage « Historique » reste choisi.
- E7: `pnpm check` réussit. Aucun test existant n'est retiré ni affaibli.

## Fichiers

À modifier : `src/i18n/language.ts`, `src/i18n/en.ts`, `src/i18n/fr.ts`, `src/main.tsx`, `src/app/Layout.tsx`, `tests/language.test.ts`, `e2e/language.spec.ts`.
Ne pas toucher : les autres écrans et le PDF.

## Décisions déjà prises

- « Historique » se dit « Classic » en anglais, et « cartes collées » se dit « cards touching ».
- Le message d'échec est dans l'en-tête, avec `role="alert"`.
- Dans les essais d'écran, bloquer le fichier avec `page.route(/assets\/en-.*\.js/, (route) => route.abort())`.
- Retirer `useLanguage()` si rien ne l'utilise.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : zéro, un et deux dans les deux langues.
2. Limite : premier passage sans clic → rien d'enregistré.
3. Erreur : fichier anglais bloqué au clic, puis débloqué ; fichier français bloqué au démarrage.
4. Clavier : bouton atteint avec Tab.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
