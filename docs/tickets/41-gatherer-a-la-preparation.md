# 41. Chercher aussi chez Gatherer pendant « Préparer les visuels »

## Objectif

Une carte sans image française chez Scryfall prend celle de Gatherer dès la préparation du deck, sans ouvrir la galerie.

## Exigences

- E1: Quand Scryfall a répondu, les cartes s'affichent tout de suite et le deck est utilisable. Gatherer complète ensuite, carte par carte.
- E2: Sont demandées à Gatherer, en français : les lignes sans extension écrite dont la carte n'est pas en français, et les lignes que Scryfall n'a pas trouvées. Jamais une ligne avec une extension écrite, ni une carte trouvée par son nom alternatif.
- E3: L'édition française la plus récente remplace la carte. Sans édition française, la carte de Scryfall reste.
- E4: Une ligne que Scryfall n'a pas trouvée prend, faute de français, l'édition anglaise la plus récente de Gatherer. Elle quitte alors la liste des cartes absentes.
- E5: Une carte que la personne a changée ou retirée entre-temps n'est jamais remplacée. Une nouvelle préparation, ou l'ouverture d'un autre deck, arrête la recherche en cours.
- E6: Pendant la recherche, une `LoadingBar` donne le pourcentage, le temps passé et l'étape : « Gatherer · carte 3 sur 12 · Sol Ring ».
- E7: Une seule page est lue par carte, et une carte écrite deux fois n'est demandée qu'une fois.
- E8: Après trois pannes de suite, la recherche s'arrête avec une phrase courte. Le deck reste utilisable. Une carte absente de Gatherer n'est pas une panne.
- E9: Sans l'aide locale, rien n'est demandé et rien ne s'affiche.
- E10: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À modifier : `src/adapters/gatherer.ts`, `src/adapters/scryfall.ts`, `src/app/deck-store.ts`, `src/ui/DuplicatorPage.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `tests/gatherer.test.ts`, `tests/scryfall.test.ts`, `e2e/duplicator.spec.ts`.
Ne pas toucher : `aide`, le PDF, `src/ui/PrintingGallery.tsx`.

## Décisions déjà prises

- `findCards` rend `flavor: boolean` dans chaque résultat, en plus de `card` et `fallback`.
- Dans `src/adapters/gatherer.ts` :

```ts
/** Cherche une édition pour chaque demande et rend chaque carte dès qu'elle est trouvée. */
export async function completeFromGatherer(
  requests: { line: number; name: string; card: Card | null }[],
  options: {
    signal?: AbortSignal;
    onStep?: (step: { index: number; total: number; name: string }) => void;
    onCard: (line: number, card: Card) => void;
  },
): Promise<{ stopped: boolean }>;
```

- La carte construite suit la même règle que celle de la galerie : même identifiant, mêmes coûts et même nom anglais que la carte de départ.
- L'avancement de Gatherer a son propre état dans le deck. `status` vaut déjà « ready » : le PDF n'attend pas.
- L'enregistrement suit la voie habituelle, une fois par carte remplacée.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : deck de trois cartes, dont une sans français chez Scryfall ; elle passe en français chez Gatherer.
2. Limite : extension écrite, nom alternatif, carte changée à la main pendant la recherche, doublons, aide absente.
3. Erreur : trois pannes de suite, puis carte absente (404) qui ne compte pas.
4. Vrai deck de 100 cartes sur le site d'essai : durée notée, cartes visibles dès la fin de Scryfall.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, durée du deck de 100 cartes, et ce qui n'a pas pu être vérifié.
