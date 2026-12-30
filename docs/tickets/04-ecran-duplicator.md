# 04. Coller une liste et voir les cartes

## Objectif

La personne colle sa liste, clique sur « Préparer les visuels » et voit ses cartes.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Tout se fait au clavier, avec un focus visible.
- E3: La liste collée n'est jamais effacée par une erreur.
- E4: Les tests simulent Scryfall avec `page.route`.
- E5: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/app/deck-store.ts`, `src/app/App.tsx`, `src/ui/DuplicatorPage.tsx`, `src/ui/DuplicatorPage.module.css`, `src/i18n/fr.ts`, `e2e/duplicator.spec.ts`.
Ne pas toucher : `src/domain` et `src/adapters`.

## Décisions déjà prises

- `src/app/deck-store.ts` : magasin Zustand avec `status` (`idle`, `loading`, `ready`, `error`), `entries` (ligne de liste et `Card | null`), `problems`, et l'action `prepare(text)`. Une nouvelle préparation annule la précédente avec `AbortController`.
- `src/ui/DuplicatorPage.tsx` : zone de texte avec étiquette « Liste de cartes », exemple de format, bouton, puis grille de cartes avec image, nom et quantité.
- `src/ui/DuplicatorPage.module.css` : de 1 à 6 colonnes selon la largeur, sans défilement horizontal à 320 px.
- `src/i18n/fr.ts` : `export const fr = { ... } as const;` contient tous les textes de l'écran. Pas encore d'autre langue.
- `App.tsx` affiche cette page. Le titre « Phyrexian Foundry » reste.
  États à montrer : vide, attente (`role="status"`, « Recherche des cartes… »), erreur (`role="alert"`, la liste reste dans le champ), cartes absentes et lignes non comprises (liste avec le numéro de ligne), succès (« 60 cartes prêtes »).
  Images : `previewUrl`, `loading="lazy"`, `width={488}` et `height={680}`, texte alternatif = nom de la carte. Une carte à deux faces montre les deux.

Présentation : deux zones à partir de 900 px (liste à gauche, cartes à droite), une seule colonne en dessous. Cartes arrondies sur `--surface`, quantité en pastille lisible, emplacements gris de la bonne taille pendant l'attente. Chaque carte a `content-visibility: auto` et `contain-intrinsic-size`. Uniquement les variables de `src/app/theme.css`.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : `4 Sol Ring` → image, nom et « 4 ».
2. Limite : largeur de 320 px → pas de défilement horizontal de la page.
3. Erreur : réponse 503 → message, liste conservée, nouvel essai possible.
4. Partiel : une carte trouvée et une absente → les deux sont signalées.
5. Volume : 100 cartes différentes, réseau simulé → le message d'attente apparaît moins de 200 ms après le clic (mesuré dans le navigateur et affiché par le test) et les images hors écran ne sont pas toutes demandées.
6. Accessibilité : axe ne trouve aucun défaut sur l'écran rempli.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
