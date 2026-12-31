# 37. Jetons français de Wizards

## Objectif

Les jetons ont leurs images françaises officielles, et « Trésor » trouve le bon jeton.

## Exigences

- E1: `src/adapters/wizards-tokens.ts` lit le catalogue `public/catalogues/jetons.json`, à la demande, une seule fois par visite. Il est validé avant usage.
- E2: Dans la galerie d'un jeton du catalogue, les images françaises puis anglaises de Wizards s'ajoutent, source « Wizards ».
- E3: Seul un jeton de même `oracleId` est proposé. Deux jetons de même nom mais différents ne se mélangent pas.
- E4: Dans la section Jetons, un nom français du catalogue (« Trésor ») est cherché chez Scryfall par son nom anglais.
- E5: L'image s'imprime avec l'aide locale, par `GET /aide/wizards/image/<chemin>`. Le chemin suit exactement `^\d{4}/[a-z0-9]+/([A-Za-z0-9]{8,24}/)?(fr|en)_[0-9a-f]{10}\.png$`. Aucune autre adresse n'est acceptée.
- E6: Sans l'aide, l'image s'affiche, et le PDF échoue avec la même phrase claire que pour Gatherer.
- E7: Le poids à l'ouverture ne change pas.
- E8: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `src/adapters/wizards-tokens.ts`, `tests/wizards-tokens.test.ts`.
Déjà présent : `public/catalogues/jetons.json`.
À modifier : `src/domain/card.ts`, `src/domain/printing.ts`, `src/adapters/printings.ts`, `src/adapters/scryfall.ts`, `src/workers/pdf.worker.ts`, `aide/server.ts`, `tests/aide.test.ts`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/gallery.spec.ts`.

## Décisions déjà prises

- Forme du catalogue : par code d'extension, `{ name, released_at, size, cards }`. Chaque carte est une liste : numéro, oracleId, nom anglais, nom français, chemin, type de carte, types.
- Chemin `2023/lci/4f1e1b404a.png` : image `https://media.wizards.com/2023/lci/fr_4f1e1b404a.png`, et `en_` pour l'anglais.
- Les quelques images `.webp` du catalogue sont ignorées : le PDF ne les lit pas encore.
- Un nom français qui désigne plusieurs jetons différents prend le plus récent.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : jeton du catalogue, français puis anglais, « Trésor » trouvé.
2. Limite : même nom et autre `oracleId`, catalogue mal formé ignoré.
3. Sécurité : chemins refusés par l'aide, comme `../` ou un autre site.
4. Écran : galerie d'un jeton, avec et sans aide.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
