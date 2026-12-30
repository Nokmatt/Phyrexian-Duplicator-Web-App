# 06. Fabriquer le PDF dans le navigateur

## Objectif

Produire un PDF A4 exact à partir des images d'origine, sans bloquer l'écran.

## Exigences

- E1: Tout ce que décrit « Décisions déjà prises » est en place.
- E2: `loadImage` est appelé une fois par adresse différente.
- E3: La progression finit à `total` sur `total`.
- E4: `pnpm check` réussit et aucun test existant n'est modifié.

## Fichiers

À créer ou modifier : `src/workers/build-pdf.ts`, `src/workers/pdf.worker.ts`, `src/adapters/pdf-client.ts`, `tests/build-pdf.test.ts`.
Ne pas toucher : `src/domain/sheet.ts`. Aucune conversion ni réduction des images.

## Décisions déjà prises

- `src/workers/build-pdf.ts` : fonction testable hors navigateur.
```ts
export type PdfInput = {
  pages: Placement[][];
  marks: Segment[];
  loadImage: (url: string) => Promise<Uint8Array>;
  onProgress: (done: number, total: number) => void;
};
export function buildPdf(input: PdfInput): Promise<Uint8Array>;
```

- `src/workers/pdf.worker.ts` : reçoit `{ type: "start", jobId, pages, marks }`, télécharge avec `fetch`, renvoie `progress`, puis `done` avec les octets (transférés) ou `error`.
- `src/adapters/pdf-client.ts` : `createPdf(pages, marks, onProgress, signal): Promise<Blob>`. Valide les messages avec Valibot, ignore un autre `jobId`, et arrête le worker à la fin, sur erreur ou sur annulation.
  Règles :
- Bibliothèque `@cantoo/pdf-lib`. Page `[PAGE.width, PAGE.height]`, image dessinée en 180 × 252 points.
- Une image utilisée plusieurs fois n'est téléchargée et incorporée qu'**une seule fois**.
- Reconnaître PNG ou JPEG par les premiers octets, pas par l'adresse. Autre format : erreur.
- Une image manquante arrête tout. Jamais de PDF incomplet.
- Traits de coupe : noir, épaisseur 0,25 point.

Ordre de travail, un fichier à la fois, `pnpm typecheck` après chacun :

1. `build-pdf.ts` : `embed(pdf, bytes)` choisit `embedPng` si les octets commencent par `89 50 4E 47`, `embedJpg` si `FF D8 FF`, sinon lève une erreur.
2. Dans `buildPdf` : une `Map<string, PDFImage>` par adresse, remplie dans l'ordre avant de dessiner. `total` = nombre d'adresses différentes ; appeler `onProgress` après chacune.
3. Pour chaque page : `addPage`, `drawImage` avec `width: CARD.width` et `height: CARD.height`, puis `drawLine` pour chaque trait. Finir par `save()`.
4. Tests de `build-pdf.ts`, sans réseau ni navigateur.
5. `pdf.worker.ts` : un écouteur `message`, un `try/catch`, trois formes de réponse. Aucune logique de page ici.
6. `pdf-client.ts` : `new Worker(new URL("../workers/pdf.worker.ts", import.meta.url), { type: "module" })`, et une seule fonction `finish()` qui appelle `terminate()`.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : 10 surfaces, 2 images → 2 pages de 595,276 × 841,890 points, relues avec `PDFDocument.load`.
2. Intégrité : les octets d'un petit JPEG se retrouvent tels quels dans le PDF. Utiliser `tests/fixtures/card.jpg` et `tests/fixtures/card.png`, déjà présents.
3. Erreur : `loadImage` échoue ou renvoie du texte → la promesse est rejetée.
4. Limite : aucune page → erreur claire, pas de PDF vide.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
