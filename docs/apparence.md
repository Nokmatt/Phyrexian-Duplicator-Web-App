# Apparence de Foundry

On doit reconnaître Foundry même sans son logo, et voir les cartes avant les commandes.

- **Valeurs** : uniquement les variables de `src/app/theme.css`, dans les deux thèmes. Une nouvelle valeur utile à deux écrans y est ajoutée.
- **Forme** : angles de `--radius`, filets d'un pixel, alignements. Pas de cadre dans un cadre, pas de cadre autour d'une carte.
- **Bords** : `--line` sépare, `--rim` borde un bouton, `--border` borde un champ de saisie (contraste de 3:1).
- **Bouton** : sa largeur est celle de son libellé. `data-variant="primary"` (rouge, angle coupé) pour la seule action de l'étape en cours.
- **Taille** : `--control` pour la hauteur visible, qui passe à 44 px au toucher. Les quantités, la langue et le thème gardent toujours une zone de 44 px (`--target`), agrandie par un espace transparent.
- **Titre de page** : `PageTitle`, avec l'emblème de l'onglet. Georgia pour la marque, les titres de page et les noms de deck ; Segoe UI ailleurs.
- **Couleurs** : jamais de teinte sur une carte ou un symbole de mana. Rien n'est ajouté aux images ni au PDF.
