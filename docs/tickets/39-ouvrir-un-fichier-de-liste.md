# 39. Ouvrir une liste depuis un fichier

## Objectif

Ouvrir un fichier texte de deck, ou le déposer sur la page, sans copier-coller.

## Exigences

- E1: Un bouton « Ouvrir un fichier » près du champ accepte les fichiers `.txt`, `.dec`, `.csv` et `.mtga`.
- E2: Déposer un fichier sur le champ fait la même chose. Le champ montre qu'il peut le recevoir.
- E3: Le contenu remplace le texte du champ. Si le champ n'était pas vide, un bouton « Reprendre l'ancienne liste » reste proposé jusqu'à la prochaine préparation.
- E4: Fichier de plus de 1 000 000 caractères, vide, ou qui n'est pas du texte : une phrase claire, et la liste ne change pas.
- E5: UTF-8 avec ou sans marque de début, UTF-16 avec marque, et Windows-1252 en dernier recours.
- E6: Un CSV avec des colonnes de quantité et de nom (« Count,Name » ou « Quantity,Card Name ») devient une liste. Un nom entre guillemets avec une virgule est bien lu.
- E7: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `src/domain/deck-file.ts`, `tests/deck-file.test.ts`.
À modifier : `src/ui/DuplicatorPage.tsx` et sa feuille de style, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/duplicator.spec.ts`.

## Décisions déjà prises

- `readDeckFile(bytes: Uint8Array): { ok: true; text: string } | { ok: false; reason: "empty" | "tooLarge" | "notText" }`, avec `TextDecoder`. Un octet nul hors UTF-16 : pas du texte.
- Colonnes d'extension et de numéro du CSV (« Edition », « Set », « Collector Number ») gardées quand elles existent, au format `1 Sol Ring (CMM) 396`.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : texte, CSV, chaque encodage.
2. Limite : guillemets, virgules, colonnes dans un autre ordre, taille maximale.
3. Erreur : image renommée en `.txt`, fichier vide.
4. Écran : bouton, dépôt, reprise de l'ancienne liste, clavier.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
