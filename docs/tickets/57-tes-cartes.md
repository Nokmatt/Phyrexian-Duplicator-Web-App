# 57. Télécharger, chercher et trier ses cartes

Dans Incubator, la liste « Tes cartes » montre les cartes faites par la personne. On ne peut ni garder leur image sur l'appareil, ni retrouver une carte quand il y en a beaucoup.

## Exigences

- E1: La liste « Tes cartes » sort d'`IncubatorPage.tsx` vers `src/ui/MyCards.tsx`, sans autre changement : mêmes boutons, mêmes textes, même question avant de supprimer. `IncubatorPage.tsx` ne perd que ce bloc et ce qui ne sert qu'à lui.
- E2: Chaque carte a un bouton « Télécharger l'image ». Il enregistre l'image gardée telle quelle, sans la redessiner ni la compresser : PNG ou JPEG selon son vrai format.
- E3: Le fichier porte le nom de la carte, sans les signes refusés par Windows (`\ / : * ? " < > |`, signes de contrôle, point ou espace final), 80 signes au plus. Un nom réservé (`CON`, `NUL`…) ou vide reçoit « carte » devant. Exemple : `Chirurgienne gobeline.png`.
- E4: Une carte à deux faces enregistre deux fichiers d'un seul clic : `Nom.png`, puis `Nom (verso).png`.
- E5: Si l'image ne se lit plus, un message clair le dit (`role="alert"`) et rien n'est enregistré.
- E6: À partir de 6 cartes, un champ de recherche et un choix de tri apparaissent, comme dans Vault : « Plus récentes » (par défaut) ou « Par nom ». La recherche ignore les accents et les majuscules. Sans résultat, une phrase le dit. Sous 6 cartes, ni l'un ni l'autre.
- E7: Textes en français et en anglais. Boutons d'au moins 44 px sur téléphone, aucun débordement à 320 px, aucun défaut axe.

## Fichiers

`src/ui/MyCards.tsx` (nouveau), son style si besoin dans un nouveau `MyCards.module.css`, `src/domain/file-name.ts` (nouveau, pour E3), `src/i18n/fr.ts`, `src/i18n/en.ts`, `src/ui/icons.tsx` si une icône manque, et des essais nouveaux : `tests/file-name.test.ts`, `e2e/my-cards.spec.ts`.

Dans `src/ui/IncubatorPage.tsx`, seul le bloc de la liste change. Ne touche pas à ses fonctions `edit`, `save` et `openFile`, ni à `SceneForm.tsx`, `scene-painter.ts`, `creations.ts`, `PrintingGallery.tsx`, `aide/` : un autre travail y est en cours.

## À savoir

- `src/ui/download.ts` enregistre déjà un fichier, et `LibraryPage.tsx` a déjà la recherche (`plain`). Réutilise ce qui existe au lieu de le recopier.
- `readableUrl` et `shownUrl` de `creations.ts` donnent l'adresse d'une image gardée ; `creationUrl(id, face)` la désigne.
- Libère les adresses `blob:` que tu crées, jamais celles que la page affiche encore.
- Aucun paquet ajouté. Le poids à l'ouverture est à 149,0 ko sur 150 permis : la page Incubator est chargée à part, garde `MyCards` avec elle.

## Critères d'acceptation

Un essai par exigence. Pour E2, les octets du fichier reçu sont égaux à ceux de l'image donnée. Pour E4, deux téléchargements sont attendus et nommés. `pnpm check` réussit, aucun test présent n'est retiré ni affaibli.
