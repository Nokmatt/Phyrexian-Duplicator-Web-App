# 95. Lire le nom d'une carte sur son image

- E1 : `readCardName` rend jusqu'à trois noms possibles, le plus sûr d'abord, pour une carte vue de face. Rien de lisible : une liste vide.
- E2 : L'image ne quitte pas le navigateur. Le lecteur, Tesseract, et ses modèles anglais et français viennent du site, au premier usage seulement : environ 6,5 Mo.
- E3 : Repères du bandeau pour 2015, 2003, 1997 et 1993, et pour un nom clair sur une grande illustration.

Mesuré le 1er janvier 2027 sur 55 cartes de Scryfall, dont 29 jamais vues pendant le réglage : 48 mènent à la bonne carte (41 par le nom exact, 7 par la recherche approchée), aucune à une mauvaise. Six des sept échecs sont des cadres de 1993 et 1997, le septième une carte dont le nom est caché. Les photos prises à la main ne sont pas mesurées.

Après une mise à jour de tesseract.js, recopier `worker.min.js` et `tesseract-core-simd-lstm.wasm.js` dans `public/ocr` : les versions vont ensemble.
