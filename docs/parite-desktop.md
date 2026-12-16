# Parité avec Phyrexian Duplicator 1.5.6

Inventaire établi par lecture du dépôt Windows `E:/MTG/git/Phyrexian-Duplicator` et de la release [v1.5.6](https://github.com/Nokmatt/Phyrexian-Duplicator/releases/tag/v1.5.6). Les chemins de la dernière colonne se réfèrent à ce dépôt desktop. Ils indiquent une preuve existante, pas un test web déjà réussi. Chaque ligne doit être reliée à au moins un test web ou à un résultat manuel daté avant la livraison. Les tests qui ne sont pas encore implémentés restent à faire.

| Domaine et comportement à préserver | Référence desktop | Vérification web à ajouter |
| --- | --- | --- |
| Texte, fichier, quantité par défaut, commandants explicites, sections et formats Moxfield/Archidekt | `gatherer.py:249`, `tests/test_input_parsing.py` | Coller/importer fichiers valides et invalides, quantités, noms complexes et commandants multiples. |
| URLs Moxfield, Archidekt, EDHREC precon, average et preview ; exclure les catégories hors deck | `src/app/infra/deck_sources.py`, `tests/test_public_deck_import.py` | Fixtures des fournisseurs, erreurs et catégories prioritaires ; tests réels seulement lorsque disponibles. |
| FR/EN, recherches Gatherer et Scryfall, pagination, variantes, noms alternatifs, Secret Lair | `gui.py` et `gatherer.py`, `tests/test_exhaustive_editions.py`, `tests/test_alternate_names.py` | Impressions exactes pour chaque langue demandée et fournisseur, faux positifs, reprise et pagination. |
| Choix initial FR prioritaire, repli avec avertissement et choix utilisateur conservé | `gatherer.py` sélection et `gui.py`, `tests/test_gui_behaviors.py` | Sans français, image anglaise signalée ; sélectionner une édition reste explicite. |
| Tokens associés, jetons explicites, références auxiliaires, noms et quantités | `gatherer.py:176`, `tests/test_accessory_tokens.py` | Fixtures mono/multiface, jetons directs et auxiliaires ; ajout manuel lorsqu’une source ne les relie pas. |
| Préparation progressive, phases, progression, journal, durée, annulation et reprise | `gui.py`, `tests/test_progressive_quality.py`, `tests/test_export_stop.py` | Progression réelle, annulation, erreurs, conservation du travail et relance. |
| Vue grille ou liste, sections, compteurs, commandants, types multiples et tokens | `gui.py`, `tests/test_list_view.py`, `tests/test_preview_filters.py` | Sections FR, quantités, redimensionnement, positions et priorité des types validées selon le desktop. |
| Recherche FR/EN et filtres de type, langue, extension, full art, foil, DPI | `tests/test_preview_filters.py`, `tests/test_edition_dialog_behavior.py` | Combinaisons, aucune langue cochée, repli DPI et conservation des sélections. |
| Modifier quantité, retirer, ajouter des cartes après préparation et carte personnalisée | `tests/test_add_to_prepared_deck.py`, `tests/test_custom_card_form.py`, `tests/test_print_removal.py` | Ajouter, retirer et modifier les exemplaires jusqu’au PDF. |
| Fenêtre d’édition, navigation précédent/suivant, choix par exemplaire, aléatoire ciblé ou global | `tests/test_edition_dialog_behavior.py`, `tests/test_edition_dialog_two_panes.py` | Changer chaque exemplaire, appliquer, annuler, naviguer sans perte de sélection. |
| Recto, verso, deux faces et DPI par exemplaire | `tests/test_edition_previews.py`, `tests/test_edition_dialog_two_panes.py` | Prévisualisation et PDF cohérents pour une et deux faces et plusieurs exemplaires. |
| Alerte sous 200 DPI, images indisponibles, recherche de variantes et vue qualité | `gui.py:7117`, `tests/test_progressive_quality.py`, `tests/test_preview_filters.py` | Suggestion de meilleure variante sans sélection automatique ; retour au deck et au PDF. |
| Bibliothèque des decks, couverture, identité couleur, progression et titres longs | `src/app/infra/saved_decks.py`, `tests/test_saved_decks.py` | Grille/liste, noms longs, cache, progression, couleurs, erreurs et ouverture. |
| Sauvegarde version 1 avec `*_assets`, reprise après fermeture et carte/dos personnalisés | `src/app/deck_session.py`, `tests/test_deck_session.py` | Import portable des anciennes sauvegardes, fichiers manquants et reprise sans perte de choix. |
| PDF A4, grille 3 × 3, 63,5 × 88,9 mm, espace 0,508 mm et repères | `gatherer.py:55`, `gatherer.py:1904`, `tests/test_pdf_output.py` | Mesurer MediaBox et positions ; comparer rendus aux originaux. |
| Recto verso bord long, dos Magic ou personnalisé et dimensions officielles | `gatherer.py:1904`, `tests/test_pdf_duplex.py`, `tests/test_gui_duplex.py` | Pages et positions miroir, face opposée, dos personnalisé et impression physique. |
| Choix du nom et destination PDF, progression, message d’erreur et ouverture du document | `gui.py` `generate`, `_open_pdf`, `tests/test_pdf_output.py` | Téléchargement navigateur, noms compatibles et erreurs non silencieuses. |
| Thème sombre/clair, boutons nommés, navigation et listes, icônes de mana | `gui.py`, `edition_gallery.py`, `src/app/core/mana_cost.py` | Accessibilité clavier/tactile, contraste, focus, zoom et rendu responsive. |
| Nettoyage sélectif du cache, gestion images unies, JPEG corrompus et reprise Range | `gatherer.py:1554`, `tests/test_image_cache.py`, `tests/test_cache_cleanup.py` | Sans effacer les decks et images personnalisées ; vérifier les originaux avant export. |

## Invariants observés et objectifs

- La carte imprimée mesure 180 × 252 points PDF, soit **63,5 × 88,9 mm**, et l’espacement est de 1,44 point, soit **0,508 mm**. La page est A4 et la grille contient trois colonnes et trois lignes. Les pages de dos sont disposées en miroir pour un retournement sur le bord long.
- `gatherer.py:1048` calcule le DPI effectif à partir des dimensions en pixels et de la taille imprimée ; l’avertissement de qualité utilise actuellement un seuil **inférieur à 200 DPI**. Une image introuvable bloque l’export ; une faible résolution provoque une confirmation.
- `gatherer.py` privilégie, lorsque disponibles, les URIs `png`, `large`, puis `normal`. Un aperçu peut être réduit à l’écran, mais l’export doit utiliser les octets de l’original choisi, sans dégradation silencieuse ni permutation d’exemplaires ou de faces.
- La préférence française ne garantit pas la meilleure résolution parmi toutes les éditions. Afficher les DPI et proposer des alternatives sans modifier silencieusement le choix ; l’utilisateur garde le contrôle.
- Les relations de tokens dépendent des données des fournisseurs. Ne jamais présenter leur découverte comme garantie exhaustive ; rendre les manques visibles et permettre l’ajout manuel.
- La conservation absolue des octets n’est pas supposée pour toutes les représentations PDF. Les tests doivent comparer les dimensions, les images intégrées et/ou leur rendu dans des conditions documentées et vérifier l’absence de réduction ou de recompression dégradante.

## État de la migration

### Mesures du plan 06 · 16 décembre 2026

Sur les deux mêmes Moxfield à cache vide, le moteur web local termine en **94,53 et 74,28 s** contre **164,86 et 135,14 s** sur Windows v1.5.6. Pour les 179 lignes hors jetons, les ensembles d’éditions et les choix par défaut correspondent. Les 189 fichiers communs ont les mêmes empreintes.

Lors du plan 06, chaque deck comportait une ligne Treasure supplémentaire côté web et des choix de jetons différents. Le [plan 07](validation-plan-07.md) a corrigé ces deux écarts et confirmé les 14 et 4 choix de jetons sur les deux Moxfield. Le [rapport du plan 06](validation-plan-06.md) distingue ces écarts historiques des contrôles sur des données identiques et détaille les six PDF vérifiés.

Les parcours web et les limites encore ouvertes sont détaillés dans le [bilan du plan 05](validation-plan-05.md) et le [registre du plan 07](validation-plan-07.md). Pour l’écran de préparation, les tests web, les écarts assumés et les points non vérifiés sont listés dans la [passe du 16 décembre 2026](validation-plan-03.md#écran-de-préparation-passe-du-16-décembre-2026). Une fonctionnalité présente dans l’application Windows demande toujours une vérification propre à la version web.
