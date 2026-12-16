# Référence PDF desktop synthétique

Ces six pages (quatre recto verso et deux recto seul) proviennent du moteur `gatherer.build_pdf` de la version desktop v1.5.6, commit `faa00fee06eacee7ddc82bedbb01c5ed51842dfc`, rendues avec PDFium à 72 DPI (échelle 1). Elles sont générées avec quatre images de test colorées 75 × 105 pixels, entièrement synthétiques, sans images de cartes réelles ni données utilisateur. Le scénario contient 11 exemplaires, dont une carte à deux faces, une édition alternative et un jeton : deux feuilles recto verso avec dos générique, ou 12 faces sur deux pages recto seul.

La référence peut être régénérée depuis un checkout de ce commit et l’environnement du projet web :

```powershell
uv run python tools/generate_desktop_pdf_reference.py --desktop ../Phyrexian-Duplicator
```

Cette commande écrase les six PNG de référence. Elle vérifie le commit desktop et refuse les changements locaux de `gatherer.py` ; justifier tout changement de référence. Les tests utilisent ces PNG localement et ne dépendent d’aucun chemin desktop absolu, réseau, imprimante ni fichier PDF privé. La tolérance de rendu est documentée dans le test. Aucune impression physique ne découle de ces références.
