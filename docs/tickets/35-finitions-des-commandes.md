# 35. Finitions des commandes

## Objectif

Les commandes sont plus discrètes et plus faciles à reconnaître, surtout sur téléphone.

## Exigences

- E1: Une petite icône devant le texte de ces boutons : Préparer les visuels, Créer le PDF, Enregistrer le deck, Importer, Ouvrir, et les quatre actions du menu « … ». Le nom vocal du bouton ne change pas.
- E2: Sous 600 px, le bouton de la liste ne montre que son icône. Son nom vocal reste complet.
- E3: Le résumé dit « 17 cartes prêtes · 18 faces · 2 feuilles A4 ».
- E4: Le pied de page montre le petit logo Foundry au-dessus des liens, sans changer leur taille ni leur place en bas.
- E5: Un bouton garde la largeur de son libellé et une hauteur de 32 à 36 px à la souris, 44 px au doigt.
- E6: `pnpm check` réussit. Un test qui compare le texte du résumé suit le nouveau texte, sans autre changement.

## Fichiers

À modifier : `src/ui/icons.tsx`, `src/ui/DuplicatorPage.tsx`, `src/ui/ExportPanel.tsx`, `src/ui/LibraryPage.tsx`, `src/ui/DeckRow.tsx`, `src/app/Footer.tsx`, leurs feuilles de style, `src/i18n/fr.ts`, `src/i18n/en.ts`, `e2e/layout.spec.ts`.
Ne pas toucher : `src/domain`, `src/adapters`, le PDF.

## Décisions déjà prises

- Icônes en SVG de 16 px dans `icons.tsx`, sur le modèle de `ListIcon` : traits de 1.6, `currentColor`, `aria-hidden`.
- Logo : `/logos/foundry.webp`, 20 px de haut, texte de remplacement vide.
- Aucune couleur nouvelle.

## Critères d'acceptation

Chaque exigence E a un test nommé.

## Plan de test

1. Normal : noms vocaux inchangés, icône présente.
2. Limite : 320, 390, 768 et 1 440 px, sans défilement horizontal, dans les deux langues.
3. Accessibilité : axe dans les deux thèmes, taille des zones de clic au doigt.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
