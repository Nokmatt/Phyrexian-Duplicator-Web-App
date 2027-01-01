# Règles du projet Phyrexian Foundry

- **Branche principale : `fork1`.** Ne jamais pousser, fusionner ni ouvrir de demande vers `main`.
- **Tout se passe dans le navigateur.** Aucun serveur, aucun compte. Une liste de cartes n'est envoyée qu'à Scryfall, pour retrouver les cartes. L'aide locale (`aide/`, ticket 32) est facultative, sur `127.0.0.1` seulement : sans elle, tout marche avec Scryfall.
- **Quatre couches** : `src/domain` (règles pures, sans React, réseau ni stockage), `src/adapters` (réseau, stockage), `src/workers` (calculs longs), `src/ui` et `src/app` (écrans). `domain` n'importe rien des autres.
- **Tout texte affiché** vient de `src/i18n/fr.ts` et `src/i18n/en.ts`, avec les mêmes clés (`incubator.fr.ts` et `incubator.en.ts` pour Incubator).
- **Données reçues** (réseau, fichiers, messages de worker) : validées avec Valibot avant usage. Jamais de `dangerouslySetInnerHTML`.
- **Image imprimée = original téléchargé**, sans recompression avec perte. Carte de 63,5 × 88,9 mm.
- **Accessibilité** : HTML d'abord, tout au clavier, focus visible, WCAG 2.2 AA visé.
- **Aucun appel réseau réel dans les tests.** Un test ne se supprime pas et ne s'affaiblit pas pour passer.
- **Aucune dépendance ajoutée** si le ticket ne la nomme pas.
- **Dépôt public** : aucun secret, aucun chemin personnel, aucune donnée privée.
- Avant de rendre un ticket : `pnpm check` doit passer.

## Qualité de l'interface

- **Couleurs, espacements et arrondis** : uniquement les variables de `src/app/theme.css`. Bouton principal : `data-variant="primary"`, un seul par écran.
- **Cinq états** pour chaque donnée chargée : vide, attente, partiel, erreur, succès. Une réponse visible en moins de 0,1 s après un clic.
- **Une barre à chaque chargement** : `LoadingBar` (`src/ui/LoadingBar.tsx`), avec un pourcentage dès que la durée se mesure, toujours le temps passé, et `detail` au-dessus : l'étape en cours, sa position et la carte traitée. Jamais un texte seul.
- **Jamais de case à cocher simple** : un réglage oui ou non passe par `Toggle` (`src/ui/Toggle.tsx`), une pastille avec un logo.
- **Rien ne saute** : la place des images et des messages est réservée. Vérifier 320, 390, 768 et 1 440 px.
- **Sobre** : pas de fenêtre surgissante pour une information, pas d'animation décorative, une phrase courte par message.

## Vitesse et évolution

- Le code chargé à l'ouverture reste sous 150 ko compressés, contrôlé par `pnpm size`. Ce qui est lourd (PDF, éditeur, langues) se charge à la demande.
- Une grille de cartes utilise `loading="lazy"` et `content-visibility: auto`.
- Une nouvelle source de cartes s'ajoute dans `src/adapters` sans toucher aux écrans. `tests/architecture.test.ts` contrôle les couches.
- Une optimisation se justifie par une mesure avant et après.
