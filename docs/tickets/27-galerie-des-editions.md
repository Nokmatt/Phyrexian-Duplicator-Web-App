# 27. Choisir l'édition dans une galerie

## Objectif

Un clic sur une carte ouvre une galerie : la carte en grand, toutes ses éditions à côté, et un bouton pour appliquer.

## Exigences

- E1: La fenêtre montre à gauche la carte en grand, avec extension, numéro, langue et définition de l'image. À droite, les vignettes de toutes les éditions trouvées par `listPrintings`.
- E2: Les vignettes arrivent page après page. Choisir une vignette change la grande image, sans toucher au deck.
- E3: « Appliquer » change la carte du deck et ferme. « Annuler », la croix, Échap et un clic sur le fond ferment sans rien changer. À la fermeture, la recherche en cours est annulée.
- E4: L'édition actuelle est choisie à l'ouverture. « Appliquer » reste inactif tant qu'elle est choisie.
- E5: Cinq états : attente, partiel (« 48 visuels, recherche en cours »), complet (« 48 visuels »), aucune autre édition, erreur avec « Réessayer ». Après une erreur, les visuels déjà reçus restent utilisables.
- E6: Une carte double face montre la face cliquée en grand. Un bouton « Voir l'autre face » la retourne. L'édition choisie vaut pour les deux faces.
- E7: Les vignettes sont un groupe de boutons radio : flèches du clavier, choix visible, nom vocal comme « Commander Masters, CMM 396, français ».
- E8: Rien ne dépasse à 320, 390, 768 et 1 440 px, ni à 844 × 390. Sur téléphone, la grande carte est au-dessus et seules les vignettes défilent.
- E9: Une édition déjà cherchée se rouvre sans nouvelle requête pendant la visite.
- E10: `pnpm check` réussit. Les essais de la carte en grand restent valables : nom de la fenêtre, « Fermer » reçoit le focus, Échap rend le focus, carte rouverte aussitôt.

## Fichiers

À créer : `src/ui/PrintingGallery.tsx`, `src/ui/PrintingGallery.module.css`, `src/app/printings-cache.ts`, `e2e/gallery.spec.ts`.
À supprimer : `src/ui/CardZoom.tsx` et sa feuille de style, remplacés par la galerie.
À modifier : `src/ui/DuplicatorPage.tsx`, `src/ui/CardTile.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`.
Ne pas toucher : le PDF, la bibliothèque, `src/adapters`.

## Décisions déjà prises

- Reprendre la logique de `CardZoom.tsx` pour `<dialog>` : `showModal`, clic sur le fond, `onClose`. Garder dans `DuplicatorPage.tsx` le numéro qui distingue une carte rouverte.
- `CardTile` appelle `onZoom(line, faceIndex)`. La galerie reçoit `{ line, card, faceIndex, onClose }`.
- `src/app/printings-cache.ts` garde en mémoire les listes complètes, par `oracleId` ou par nom. Une liste partielle n'est jamais gardée.
- Vignettes avec `card.faces[0].previewUrl`, `loading="lazy"`, `content-visibility: auto`, largeur d'environ 7 rem. Une image de basse définition porte le mot « Basse définition ».
- Le titre de la fenêtre est le nom de la face montrée. Aucun cadre autour des cartes. Couleurs et espacements de `theme.css`. « Appliquer » a `data-variant="primary"`.
- Largeur de la fenêtre : `min(94vw, 64rem)`, hauteur au plus `92dvh`.

## Critères d'acceptation

Chaque exigence E a un test nommé. Aucune erreur dans la console du navigateur.

## Plan de test

Dans `e2e/gallery.spec.ts`, avec de fausses réponses de Scryfall :

1. Normal : ouvrir, choisir une édition française, appliquer, la ligne sous le compteur change, et le choix est encore là après rechargement.
2. Annuler : les quatre façons de fermer ne changent rien.
3. Limite : deux pages de résultats, puis réouverture sans nouvelle requête.
4. Erreur : panne à la deuxième page, visuels gardés, « Réessayer » fonctionne.
5. Double face : retourner, appliquer, les deux faces changent.
6. Clavier et taille : flèches, Entrée sur « Appliquer », cinq tailles d'écran, contrôle axe dans les deux thèmes.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
