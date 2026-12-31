# 32. Aide locale : lire Gatherer

## Objectif

Un petit programme facultatif, sur l'ordinateur de la personne, sert le site et lit les éditions de Gatherer, que le navigateur ne peut pas lire seul.

## Exigences

- E1: `pnpm aide` démarre un serveur sur `127.0.0.1`, port 4180 ou celui de la variable `PORT`. Il sert le dossier `dist`, avec `index.html` pour les adresses du site.
- E2: `GET /aide/etat` rend `{ "version": 1 }`.
- E3: `GET /aide/gatherer/editions?slug=sol-ring&lang=fr` rend toutes les éditions, toutes pages comprises. `lang` vaut `fr` ou `en`.
- E4: `GET /aide/gatherer/image/medium/<64 caractères hexadécimaux>.png` rend l'image. Aucune route n'accepte une adresse complète : ce programme ne relaie que Gatherer.
- E5: Seules les requêtes `GET` avec un en-tête `Host` de `127.0.0.1` ou `localhost` sont acceptées. Un chemin ne sort jamais de `dist`.
- E6: Une requête à la fois vers Gatherer, au moins 250 ms entre deux départs. Réponses 429, 500, 502, 503 et 504 : deux nouveaux essais, en respectant `Retry-After` jusqu'à 60 s.
- E7: Les listes sont gardées 24 h en mémoire, 200 au plus. Une liste vide ou incomplète n'est jamais gardée.
- E8: Gatherer en panne : réponse 502 avec `{ "erreur": "gatherer" }`, sans arrêter le programme.
- E9: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `aide/server.ts`, `aide/gatherer.ts`, `aide/main.ts`, `tests/aide.test.ts`, `tests/fixtures/gatherer.ts`.
À modifier : `package.json` (script `aide` : `node aide/main.ts`), `tsconfig.json` (ajouter `aide` à `include`).
Ne pas toucher : `src`, `e2e`.

## Décisions déjà prises

- Modules de Node seulement, aucune dépendance. Node 26 lit le TypeScript : ni `enum`, ni `namespace`, ni propriétés de constructeur. Imports avec `.ts`.
- `aide/server.ts` : `export function createAide(options: { dist: string; fetch?: typeof fetch; wait?: (ms: number) => Promise<void>; now?: () => number }): import("node:http").Server`.
- `aide/gatherer.ts` : `export function readPrintings(html: string): GathererPrinting[]`, `export function readTotalPages(html: string): number`.

```ts
export type GathererPrinting = {
  id: string;
  name: string;
  oracleName: string;
  set: string;
  setName: string;
  number: string;
  lang: "fr" | "en";
  releasedAt: string;
  /** Une image par face : fichier de la route `/aide/gatherer/image/`, comme « medium/ABC….png ». */
  faces: { name: string; file: string }[];
};
```

Format des pages, `https://gatherer.wizards.com/prints/<slug>/<fr-fr|en-us>?page=N` :

- La page contient des appels `self.__next_f.push([1,"…"])`. Lire chaque texte avec `JSON.parse`, puis les mettre bout à bout.
- Dans ce texte, chaque carte est un objet JSON qui commence par `{"resourceId":`. Trouver sa fin en comptant les accolades hors des chaînes, en tenant compte des `\"`. Le même identifiant peut revenir : le garder une fois.
- Nombre de pages : `"totalPages":<nombre>`, 1 si absent.
- Champs : `resourceId`, `instanceName` (nom imprimé), `oracleName` (nom anglais), `setCode`, `setName`, `cardNumber`, `languageCode`, `setReleaseDate` (« 2026-11-13T00:00:00Z », garder les 10 premiers caractères), `imageUrls.default`.
- `imageUrls.default` : `https://gatherer-static.wizards.com/Cards/medium/<64 hexa>.png`. Une carte sans image valable est ignorée.
- Deuxième face : `compositeCard`, seulement si son propre `compositeType` vaut `Doublefaced`, avec ses propres `instanceName` et `imageUrls`.
- `slug` : lettres minuscules, chiffres et tirets, 200 caractères au plus ; sinon réponse 400.
- En-têtes envoyés : `User-Agent: PhyrexianFoundry/1.0`, `Accept: text/html`. Limite de 90 s par requête.

## Critères d'acceptation

Chaque exigence E a un test nommé. Aucun test n'appelle le vrai site.

## Plan de test

1. Normal : deux pages, français et anglais, double face.
2. Limite : même carte deux fois, accolades et guillemets dans un texte, carte sans image, liste relue sans nouvelle requête.
3. Erreur : 429 puis succès, panne après trois essais, page vide non gardée.
4. Sécurité : `Host` étranger, `POST`, chemin `/../package.json` et sa forme encodée, nom d'image invalide, slug invalide.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
