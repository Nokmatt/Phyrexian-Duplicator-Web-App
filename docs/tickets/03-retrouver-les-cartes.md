# 03. Retrouver les cartes chez Scryfall

## Objectif

À partir de noms français ou anglais, obtenir les cartes, leurs faces et l'adresse de leurs images.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Aucun nom demandé ne disparaît : il est dans `found` ou dans `missing`.
- E3: `fetch` et `wait` sont remplacés dans tous les tests.
- E4: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/domain/card.ts`, `src/adapters/scryfall.ts`, `tests/scryfall.test.ts`.
Ne pas toucher : Les écrans. Aucun appel réel à Scryfall dans les tests.

## Décisions déjà prises

Créer `src/domain/card.ts`, `src/adapters/scryfall.ts` et `tests/scryfall.test.ts`.

```ts
// src/domain/card.ts
export type CardFace = { name: string; previewUrl: string; originalUrl: string };
export type Card = {
  id: string;
  name: string;
  set: string;
  number: string;
  lang: string;
  faces: CardFace[];
};
// src/adapters/scryfall.ts
export type LookupResult = { found: Map<string, Card>; missing: string[] };
export type LookupOptions = {
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
};
export function findCards(names: string[], options?: LookupOptions): Promise<LookupResult>;
```
`found` a pour clé le nom demandé, tel quel.

1. Enlever les doublons, puis envoyer des paquets de 75 noms au plus : `POST https://api.scryfall.com/cards/collection`, corps `{"identifiers":[{"name":"Sol Ring"}]}`. Pour un nom avec `//`, envoyer seulement la partie avant.
2. La réponse contient `data` (cartes trouvées) et `not_found` (`[{"name": "..."}]`). Associer chaque carte au nom demandé en comparant, sans majuscules, `name` entier ou le nom de sa première face.
3. Pour chaque nom de `not_found`, essayer `GET https://api.scryfall.com/cards/search?include_multilingual=true&q=!"NOM" lang:any`, avec la valeur de `q` encodée. Prendre la première carte. Un 404 veut dire « absente ». Exemple vérifié : `Anneau solaire` donne `Sol Ring`.
4. Attendre 550 ms entre deux requêtes avec `wait`. Limite de Scryfall : 2 par seconde.
5. Sur 429, attendre 30 s et réessayer une fois. Sur une autre erreur, lever `Error("Scryfall indisponible")`.
6. Images : `image_uris.normal` pour `previewUrl` et `image_uris.png` pour `originalUrl`. Si `image_uris` manque au niveau de la carte, utiliser celui de chaque élément de `card_faces`.
7. Valider les réponses avec Valibot, seulement pour les champs utilisés. Refuser une adresse d'image qui n'est pas en `https://cards.scryfall.io/`.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : `Sol Ring` et `Delver of Secrets // Insectile Aberration` → 1 face et 2 faces.
2. Limite : 76 noms → 2 paquets, une attente entre les deux.
3. Repli : `Anneau solaire` absent du paquet, trouvé par la recherche.
4. Erreur : 404 → `missing` ; 503 → « Scryfall indisponible » ; image d'un autre site → refusée.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
