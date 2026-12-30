# 12. Garder le pied de page en bas et ajouter l'onglet Augur

## Objectif

La mention « Site de fans non officiel… » est toujours en bas, sur tous les onglets. Un onglet Augur annonce un outil à venir.

## Exigences

- E1: Page courte : pied de page en bas de l'écran. Page longue : pied de page après le contenu.
- E2: C'est vrai sur Duplicator, Incubator, Augur et la page introuvable, à 320 et 1440 px.
- E3: L'onglet Augur ouvre `/augur`, avec son logo `public/logos/augur.webp` de 192 × 192.
- E4: `pnpm check` réussit. Aucun test existant n'est retiré.

## Décisions déjà prises

- La mention est dans `Layout.tsx`, commun à toutes les pages.
- La page Augur dit seulement que l'outil arrivera plus tard. Ne rien inventer sur son contenu.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié.
