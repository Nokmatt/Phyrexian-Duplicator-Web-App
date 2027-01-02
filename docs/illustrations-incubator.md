# Incubator • Recherche d’illustrations

## Mode d’emploi

Ouvrir une carte officielle, choisir **Illustrations officielles**, puis **Autres sources et tirages** sous une vignette. La sélection principale conserve l’artiste et télécharge la découpe d’illustration de Scryfall. Le filtre accepte également le code d’un autre tirage du même dessin.

Pour comparer une version plus grande, sélectionner des fichiers autorisés de la même illustration, dépourvus de texte et de cadre. Incubator affiche la source gagnante et ses dimensions avant validation. Les fichiers restent dans le navigateur. Le nom de la carte est envoyé à Art of MTG uniquement lors de l’ouverture volontaire de ce lien. Une fiche MTGPics reçoit une référence d’édition et un numéro. Vérifier le titre et l’artiste sur la fiche externe, car certains codes ou numéros diffèrent entre catalogues.

## Vérification ponctuelle du 2 janvier 2027

Les vérifications portent sur les métadonnées et les liens publics. Une vignette de galerie ne garantit ni la résolution finale, ni le droit d’utiliser l’image, ni une correspondance exacte avec la variante. Ce relevé ne mesure pas tout le catalogue.

| Tirage                                                        | Scryfall | Galerie MTGPics               |
| ------------------------------------------------------------- | -------- | ----------------------------- |
| [Mage d’écho ROE 64](https://www.mtgpics.com/card?ref=roe064) | art_crop | vignette d’illustration       |
| [Ezio ACR 25](https://www.mtgpics.com/card?ref=acr025)        | art_crop | illustration annoncée absente |
| [Adéwalé ACR 136](https://www.mtgpics.com/card?ref=acr136)    | art_crop | illustration annoncée absente |
| [AFR 1](https://www.mtgpics.com/card?ref=afr001)              | art_crop | vignette d’illustration       |
| [ELD 1](https://www.mtgpics.com/card?ref=eld001)              | art_crop | plusieurs vignettes           |
| [M21 1](https://www.mtgpics.com/card?ref=m21001)              | art_crop | renvoi à une autre édition    |
| [LCI 50](https://www.mtgpics.com/card?ref=lci050)             | art_crop | vignette d’illustration       |
| [Gollum HOB 71](https://api.scryfall.com/cards/hob/71)        | art_crop | non vérifié                   |

La [fiche Commander 2013 de Mage d’écho](https://www.mtgpics.com/card?ref=13c043) propose une illustration. Le [sélecteur de Sol Ring](https://www.mtgpics.com/card?ref=13c259) confirme que Commander 2013 à 2017 utilise 13c à 17c, puis Commander 2018 à 2021 utilise c18 à c21. Les références non numériques restent visibles sans lien direct.

## Choix des sources

- [Scryfall](https://scryfall.com/docs/api/images) fournit la découpe art_crop. Requête par identifiant Oracle, variantes et pages successives. Priorité au statut highres_scan, puis au tirage le plus récent dans un même groupe. L’identifiant d’illustration de la face regroupe les réimpressions. En son absence, garder le tirage et le côté distincts. Aucune substitution d’un recto à un verso absent. Les images provisoires et manquantes sont écartées. Une découpe peut rester imparfaite sur des cadres inhabituels. Respecter les [restrictions de volume](https://scryfall.com/docs/faqs/i-m-having-trouble-accessing-the-scryfall-api-or-i-m-blocked-17). Deux URL de secours au plus pour la même illustration, arrêt sur réponse 429.
- [MTGPics](https://www.mtgpics.com/) permet la consultation de fiches et de galeries. Les notices attribuent les droits à Wizards. Pas d’autorisation publique de collecte ou de réhébergement identifiée. Lien par tirage quand le format le permet, accueil sinon. Aucune déduction d’URL de fichier à partir de la miniature.
- [Art of MTG](https://www.artofmtg.com/mtg-sets/) recense des éditions et des artistes. Le site réserve les droits des illustrateurs et de Wizards. Sa recherche publique est accessible. L’API WordPress des médias a annoncé neuf correspondances pour Lightning Bolt mais a rendu un tableau vide. La recherche d’articles renvoie aussi des interviews. Aucune de ces réponses ne prouve la présence d’un fichier art-only précis. Accès par recherche externe.
- [MTGJSON](https://www.mtgjson.com/data-models/identifiers/) fournit notamment des identifiants Scryfall. [MTG API](https://docs.magicthegathering.io/) propose des fiches et des images de cartes. Aucun flux supplémentaire vérifié d’illustrations seules pour ces tirages. Les [fonds d’écran de Wizards](https://magic.wizards.com/en/news/feature/lost-wallpapers-2012-12-06) sont une sélection éditoriale qui peut contenir des logos. Aucun retrait de marquage ni import automatique.
- [Politique de contenu de fans de Wizards](https://company.wizards.com/en/legal/fancontentpolicy). Conserver les crédits, mentions et droits. La disponibilité d’une image sur un site public ne vaut pas autorisation de la redistribuer. Les conditions propres aux licences partenaires restent à vérifier pour chaque usage.

## Qualité et limites

Seuls les fichiers choisis par la personne et la découpe retenue sont comparés. JPEG, PNG, WebP et AVIF jusqu’à 40 Mo par fichier. Le navigateur décode les candidats un à un et libère chaque bitmap. Le nombre de pixels départage les fichiers valides. À égalité la première source est conservée. Ce critère ne mesure ni les artefacts de compression ni la netteté optique. Il ne valide pas non plus le sujet du fichier local. Le fichier choisi est transmis intact à l’éditeur. Aucun agrandissement artificiel ou dessin généré pour combler un manque. Le rendu de carte complet et l’export PDF restent des étapes distinctes.
