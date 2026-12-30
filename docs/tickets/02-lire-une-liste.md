# 02. Lire une liste de cartes collée

## Objectif

Transformer un texte collé en lignes de cartes sûres, sans perdre une ligne en silence.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: Chaque règle a au moins un test.
- E3: Le fichier n'importe rien.
- E4: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/domain/decklist.ts`, `tests/decklist.test.ts`.
Ne pas toucher : Les écrans et le réseau.

## Décisions déjà prises

Créer `src/domain/decklist.ts` et `tests/decklist.test.ts`.

```ts
export type DeckSection = "main" | "commander" | "sideboard";
export type DeckLine = { line: number; quantity: number; name: string; section: DeckSection };
export type DeckProblem = { line: number; text: string; reason: "quantity" | "name" };
export function parseDecklist(text: string): { entries: DeckLine[]; problems: DeckProblem[] };
```
Règles :

- `4 Sol Ring`, `4x Sol Ring` et `Sol Ring` (quantité 1) sont acceptés.
- Quantité de 1 à 500 ; sinon la ligne va dans `problems` avec `quantity`.
- Une fin de ligne comme `(CMM) 123` ou `(CMM) 123 *F*` est retirée du nom.
- `Commander`, `Commandant`, `Deck`, `Main`, `Sideboard` et `Réserve`, seuls sur une ligne, avec ou sans `:`, changent de section. Majuscules et minuscules sont équivalentes.
- Lignes vides et lignes commençant par `//` ou `#` : ignorées.
- Fins de ligne Windows, espaces insécables et marque BOM : acceptés.
- `1 Delver of Secrets // Insectile Aberration` garde son nom entier.
- L'ordre et les doublons sont conservés. `line` commence à 1.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : liste de 5 lignes avec les trois formes → 5 entrées exactes.
2. Limite : quantités 0, 1, 500, 501 → refus, accepté, accepté, refus.
3. Erreur : `4x` sans nom → un problème `name`, avec le bon numéro de ligne.
4. Texte vide → deux listes vides.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
