# 28. Filtrer les éditions

## Objectif

Retrouver vite la bonne édition parmi des dizaines, et passer d'une carte à la suivante.

## Exigences

- E1: Filtres de la galerie : source (toutes, Scryfall, Gatherer), langue (toutes, français, anglais), « Pleine illustration », « Foil », « Image nette », et un champ pour l'extension (nom ou code).
- E2: Les filtres se combinent. Le nombre affiché suit : « 12 visuels sur 48 ».
- E3: Filtrer ne change jamais l'édition choisie, même si elle n'est plus dans la liste.
- E4: Aucun résultat : une phrase et un bouton « Effacer les filtres ».
- E5: Les filtres restent en place d'une carte à l'autre pendant la visite.
- E6: Ctrl + Entrée applique et ouvre la carte suivante du deck, dans l'ordre de l'écran. À la dernière carte, la fenêtre se ferme. Un bouton « Appliquer et suivante » fait la même chose.
- E7: Un lien « Chercher sur Scryfall » ouvre la carte dans un nouvel onglet.
- E8: Gatherer ne dit pas si une carte est en pleine illustration ou foil. Ses éditions reprennent ces informations du même tirage chez Scryfall, même extension et même numéro, s'il existe. « Image nette » ne cache que les images signalées floues par Scryfall.
- E9: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `tests/printing-filters.test.ts`.
À modifier : `src/domain/printing.ts`, `src/ui/PrintingGallery.tsx` et sa feuille de style, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/gallery.spec.ts`.
Ne pas toucher : `src/adapters`, le PDF, la bibliothèque.

## Décisions déjà prises

Dans `src/domain/printing.ts` :

```ts
export type PrintingFilters = {
  source: "all" | ImageSource;
  lang: "all" | "fr" | "en";
  fullArt: boolean;
  foil: boolean;
  highRes: boolean;
  /** Nom ou code d'extension, sans tenir compte de la casse ni des accents. */
  set: string;
};
export const NO_FILTERS: PrintingFilters;
export function filterPrintings(printings: Printing[], filters: PrintingFilters): Printing[];
```

- Les filtres vivent dans `DuplicatorPage.tsx`, passés à la galerie.
- Lien : `https://scryfall.com/search?q=` suivi du nom exact entre guillemets, encodé, avec `rel="noreferrer"`.
- Sur téléphone, les filtres tiennent dans un bloc repliable, fermé au départ.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal, `tests/printing-filters.test.ts` : chaque filtre seul, puis combinés ; une édition Gatherer retrouvée par le tirage Scryfall.
2. Limite, même fichier : aucun filtre rend tout, extension écrite avec accents ou en majuscules.
3. Écran, `e2e/gallery.spec.ts` : filtrer, aucun résultat, effacer.
4. Clavier : Ctrl + Entrée sur deux cartes de suite, puis fermeture à la dernière.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
