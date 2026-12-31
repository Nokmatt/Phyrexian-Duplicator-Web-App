# 33. Gatherer dans la galerie et dans le PDF

## Objectif

Quand l'aide locale est là, la galerie ajoute les éditions de Gatherer, et elles s'impriment. Sans elle, le site marche comme avant.

## Exigences

- E1: La galerie demande `/aide/etat` une seule fois par visite. Sans réponse valable en 2 s, aucune autre requête vers l'aide n'est faite et aucun message d'erreur ne s'affiche.
- E2: Avec l'aide, les éditions de Gatherer rejoignent celles de Scryfall : tout le français des deux sources d'abord, puis tout l'anglais, du plus récent au plus ancien.
- E3: Chaque édition donne sa source, « Scryfall » ou « Gatherer », dans le détail et dans le nom vocal.
- E4: Une panne de Gatherer garde les visuels de Scryfall et affiche une phrase avec « Réessayer ».
- E5: Une édition de Gatherer se choisit, s'enregistre, s'exporte et s'imprime. Le PDF garde l'image d'origine sans perte.
- E6: Sans l'aide, un deck qui contient une image de Gatherer s'ouvre et s'affiche. Le PDF échoue avec une phrase claire, jamais avec une image manquante.
- E7: Les origines d'images admises sont une liste fermée, partout : réseau, enregistrement et fichier importé.
- E8: Pendant la lecture de Gatherer, la galerie montre une `LoadingBar`, en plus des visuels déjà là.
- E9: Chaque édition de Gatherer porte la pastille DPI et la taille, par `ImageQuality`, comme celles de Scryfall.
- E10: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Fichiers

À créer : `src/adapters/gatherer.ts`, `tests/gatherer.test.ts`.
À modifier : `src/domain/card.ts`, `src/domain/printing.ts`, `src/adapters/printings.ts`, `src/adapters/project-store.ts`, `src/workers/pdf.worker.ts`, `src/ui/PrintingGallery.tsx`, `src/ui/ExportPanel.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/gallery.spec.ts`.
Ne pas toucher : `aide`, `src/domain/sheet.ts`, `src/adapters/scryfall.ts`.

## Décisions déjà prises

- `src/domain/card.ts` : ajouter `GATHERER_IMAGE_ORIGIN = "https://gatherer-static.wizards.com/Cards/"` et `isCardImage(url: string): boolean`.
- Le deck garde l'adresse d'origine de l'image. Le navigateur sait l'afficher ; le worker du PDF la télécharge par `/aide/gatherer/image/`.
- `Printing.source` devient `"scryfall" | "gatherer"`. Pour Gatherer : `fullArt` et `foil` faux, `highRes` inconnu : seule la pastille DPI juge l'image. `card.id` : `gatherer:` suivi de l'identifiant.
- La carte garde les `oracleId`, coûts de mana et noms anglais de la carte de départ. Seuls l'extension, le numéro, la langue et les images changent.
- `slug` : première face du nom anglais, sans accents ni apostrophes, en minuscules, tout le reste remplacé par un tiret.
- L'aide rend une page à la fois avec `&page=N` : `{ page, pages, editions }`, pour dire en direct où en est la lecture.
- Une carte absente de Gatherer (réponse 404), comme les noms à accents, garde Scryfall et le dit en une phrase, sans « Réessayer ».
- Garder seulement les cartes dont `oracleName` est le nom anglais de la carte ou de sa première face, sans tenir compte de la casse ni des accents.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal, `tests/gatherer.test.ts` : liste convertie, double face, slug de « Lim-Dûl's Vault » et de « Fire // Ice ».
2. Limite : aide absente, réponse mal formée, autre carte de même slug ignorée.
3. Erreur : panne de Gatherer, visuels de Scryfall gardés.
4. Écran, `e2e/gallery.spec.ts` : avec et sans aide, choisir une édition de Gatherer, créer le PDF.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
