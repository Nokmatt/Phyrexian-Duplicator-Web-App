# 08. Donner au site son identité et ses deux thèmes

## Objectif

Un en-tête, une navigation, un pied de page, un thème sombre et un thème clair.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Contraste d'au moins 4,5:1 pour le texte dans les deux thèmes, vérifié par axe.
- E3: La liste préparée est toujours là après un aller-retour vers Incubator.
- E4: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/app/router.tsx`, `src/app/Layout.tsx`, `src/app/theme.css`, `src/app/App.tsx`, `src/i18n/fr.ts`, `e2e/layout.spec.ts`.
Ne pas toucher : Le fonctionnement de l'import et du PDF.

## Décisions déjà prises

- `src/app/router.tsx` : TanStack Router, routes écrites dans le code, sans générateur. `/` = Duplicator, `/incubator` = « Incubator arrive bientôt », autre adresse = page introuvable avec un lien vers l'accueil.
- La page `/` garde un seul titre `h1`, « Phyrexian Foundry ».
- `src/app/Layout.tsx` : en-tête avec nom et logo, navigation Duplicator et Incubator, pied de page.
- `src/app/theme.css` : couleurs en variables CSS. Sombre par défaut : noir verdâtre, acier, vert phyrexian. Clair : fond clair, même accent assombri.
- Bouton de thème. Le choix est gardé dans `localStorage` ; si le stockage est refusé, le site fonctionne quand même.
- Logos : utiliser ceux de `public/logos/` s'ils existent. Sinon, afficher le nom en texte. N'en dessiner aucun.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : passer en clair, recharger → le site reste clair.
2. Limite : 320 px et 1 440 px → navigation utilisable, pas de défilement horizontal.
3. Erreur : `/inconnu` → page introuvable et lien vers l'accueil.
4. Accessibilité : axe sur les deux pages, dans les deux thèmes.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
