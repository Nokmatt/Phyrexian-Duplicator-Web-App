# Suivi du plan 04 : sauvegardes et impression

## Parcours disponibles

La bibliothèque locale est stockée sous `.data/phyrexian/` (modifiable par `PHYREXIAN_DECK_DIR`) et séparée du cache. Les archives ZIP contiennent les images originales référencées ainsi que les choix par exemplaire et par face, les tokens, la couverture et les réglages de dos. Les archives sont contrôlées avant restauration et peuvent être téléchargées ou réimportées. La liste affiche les couleurs seulement si les données existent ; une identité partielle est signalée. Une miniature de couverture ne remplace jamais l’original.

Un deck desktop préparé peut être importé via un ZIP contenant son JSON version 1 à la racine et, si nécessaire, son dossier `<nom>_assets/`. Les originaux distants sélectionnés sont récupérés auprès des fournisseurs. Les préparations desktop interrompues et les images personnalisées multifaces sont actuellement refusées pour éviter une perte de données.

L’export PDF est asynchrone et refuse une image originale manquante. Les choix, faces et tokens sont figés au lancement. Le PDF utilise A4, des cartes de 63,5 × 88,9 mm, une grille 3 × 3, 0,508 mm entre cartes et des repères. En recto verso, la page des dos est disposée pour un retournement sur le bord long. Les visuels insuffisants sont signalés et ne sont pas remplacés automatiquement. Télécharger le résultat et imprimer à 100 %.

## Vérifications réellement effectuées

- Tests automatisés : géométrie des pages, dimensions, disposition miroir, images originales et choix par exemplaire, rendu raster, visuels manquants, annulation et refus de téléchargement incomplet ; sauvegarde, fermeture simulée du serveur, suppression de l’image du cache, restauration et génération de PDF. Un deck synthétique de 100 cartes a été enregistré, rouvert puis exporté en recto verso.
- Essai réel limité sur `1 Sol Ring` en FR/EN : 337 impressions, original français de 744 × 1 039 pixels (environ 297 DPI), sauvegarde portable de 1 113 318 octets, redémarrage simulé, réouverture et export A4 recto verso de deux pages. Cet essai ne représente pas un deck complet et n’est pas un test physique.

## Limites avant validation finale

- Après un arrêt explicite ou un échec, le dernier point cohérent d’une préparation initiale peut être enregistré manuellement dans la bibliothèque et repris après redémarrage : les lignes importées, options, références de tokens, choix publiés et originaux sont conservés. Une carte en cours et la phase tokens en cours sont reprises depuis le dernier point cohérent. Un point automatique est aussi enregistré en arrière-plan à des frontières cohérentes pour les préparations initiales et leurs reprises. Après fermeture brutale, seule la dernière sauvegarde effectivement publiée est récupérable ; une carte récente peut devoir être retraitée. Les ajouts conservent le deck d’origine et les lignes préparées dans un point de reprise. Après préparation, les choix validés et les options d’impression sont enregistrés automatiquement. La reprise d’un brouillon reste en cours jusqu’à la vérification de sa nouvelle copie. En cas d’échec d’écriture, le brouillon précédent reste récupérable.
- Les archives sont limitées à 256 Mio, les images à 32 Mio chacune et les manifestes JSON à 32 Mio avant compression dans cette version. Le [plan 06](validation-plan-06.md) porte la limite du manifeste à 160 Mio. Cette dernière limite est commune aux reprises et aux archives portables. Conserver une copie indépendante du serveur.
- Un essai local de 100 exemplaires sur des images réelles est décrit dans le [bilan de validation](validation-plan-05.md). Un import complet en ligne depuis un fournisseur, une impression physique et le contrôle de l’alignement sur papier restent à effectuer.
- Les droits applicables aux visuels et à la publication doivent être vérifiés. Les sauvegardes locales peuvent contenir les images originales et doivent être protégées comme des données utilisateur.

## Comparaison desktop/web du 14 décembre 2026

Deux PDF recto verso ont été générés localement avec les moteurs desktop (`main`) et web sur les mêmes images synthétiques PNG de 750 × 1 050 pixels : 11 cartes, dont une carte à deux faces, deux feuilles et quatre pages. Le rendu des quatre pages avec PDFium à 72 DPI est identique pixel par pixel (501 832 pixels par page). Cette comparaison couvre les visuels, positions, repères et l’orientation dans ce cas ; elle ne constitue ni une vérification de toutes les images et options, ni une impression physique.

## Vérifications complémentaires

Une photo personnalisée avec orientation EXIF est maintenant présentée dans le même sens dans les miniatures, les dimensions/DPI et le PDF ; un test vérifie que les octets originaux restent inchangés. Les archives malformées et les identifiants d’édition dupliqués sont refusés. Les tests de reprise automatique couvrent notamment l’arrêt brutal d’un processus par `os._exit`, un redémarrage simulé, une image copiée indépendamment du cache, une corruption, une panne d’écriture et l’annulation concurrente. Ces tests ne remplacent pas une simulation de coupure électrique sur du matériel réel.

## Références de parité automatisées

Le jeu de référence comprend désormais quatre pages recto verso et deux pages recto seul, produites par le moteur desktop v1.5.6 (`faa00fee06eacee7ddc82bedbb01c5ed51842dfc`) à partir de quatre images synthétiques. Le test web vérifie les dimensions A4, l’ordre et la résolution des images intégrées, puis compare les rendus raster à 72 DPI. Une tolérance de 0,1 % des pixels au-delà de trois niveaux d’écart couvre les différences mineures de rasterisation ; elle n’est pas une tolérance d’impression physique. Le générateur des fixtures exige ce commit desktop et refuse les changements locaux de `gatherer.py`.
