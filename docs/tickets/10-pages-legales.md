# 10. Ajouter les pages légales provisoires

## Objectif

Les pages légales existent et sont accessibles partout, avec un texte provisoire honnête.

## Exigences

- E1: Les sept pages s'ouvrent au clavier depuis le pied de page, en français et en anglais.
- E2: Chaque page porte le bandeau « Texte provisoire, à compléter avant la mise en ligne ».
- E3: Aucune information inventée : « À compléter » pour l'éditeur, l'hébergeur et le contact.
- E4: Les textes longs ne sont chargés qu'à l'ouverture d'une page légale.
- E5: La mention du site de fans reste en bas, sur toutes les pages.
- E6: `pnpm check` réussit. Aucun test existant n'est retiré ni affaibli, sauf ceux nommés ici.

## Fichiers

À créer ou modifier : `src/ui/LegalPage.tsx`, `src/i18n/legal.fr.ts`, `src/i18n/legal.en.ts`, `src/app/router.tsx`, `src/app/Layout.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/legal.spec.ts`.
Ne pas toucher : les autres écrans.

## Décisions déjà prises

- Adresses : `/legal/conditions`, `/legal/mentions`, `/legal/confidentialite`, `/legal/cookies`, `/legal/propriete`, `/legal/credits`, `/legal/contact`. Une seule page réutilisable. Une autre adresse donne la page introuvable.
- Les deux fichiers de textes ont la même forme, vérifiée par TypeScript.
- Faits exacts à écrire : pas de compte ; pas de serveur à nous qui traite les listes ; les noms de cartes et les images sont demandés à Scryfall, qui reçoit donc l'adresse IP, comme l'hébergeur du site ; la langue et le thème sont gardés dans le navigateur ; aucun traceur publicitaire ; site non officiel, sans lien avec Wizards of the Coast ni Scryfall.
- Ne pas écrire qu'aucune donnée n'est traitée. Ne pas affirmer que tous les usages sont autorisés.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : ouvrir chaque lien dans les deux langues → bon titre et bandeau.
2. Limite : ouvrir directement une adresse ; adresse inconnue sous `/legal/`.
3. Accessibilité : axe sur une page légale, clavier, 320 px sans défilement horizontal.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
