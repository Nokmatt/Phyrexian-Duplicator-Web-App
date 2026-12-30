# Règles du projet Phyrexian Foundry

- **Branche principale : `fork1`.** Ne jamais pousser, fusionner ni ouvrir de demande vers `main`.
- **Tout se passe dans le navigateur.** Aucun serveur, aucun compte. Une liste de cartes n'est envoyée qu'à Scryfall, pour retrouver les cartes.
- **Quatre couches** : `src/domain` (règles pures, sans React, réseau ni stockage), `src/adapters` (réseau, stockage), `src/workers` (calculs longs), `src/ui` et `src/app` (écrans). `domain` n'importe rien des autres.
- **Tout texte affiché** vient de `src/i18n/fr.ts` et `src/i18n/en.ts`, avec les mêmes clés.
- **Données reçues** (réseau, fichiers, messages de worker) : validées avec Valibot avant usage. Jamais de `dangerouslySetInnerHTML`.
- **Image imprimée = original téléchargé**, sans recompression avec perte. Carte de 63,5 × 88,9 mm.
- **Accessibilité** : HTML d'abord, tout au clavier, focus visible, WCAG 2.2 AA visé.
- **Aucun appel réseau réel dans les tests.** Un test ne se supprime pas et ne s'affaiblit pas pour passer.
- **Aucune dépendance ajoutée** si le ticket ne la nomme pas.
- **Dépôt public** : aucun secret, aucun chemin personnel, aucune donnée privée.
- Avant de rendre un ticket : `pnpm check` doit passer.
