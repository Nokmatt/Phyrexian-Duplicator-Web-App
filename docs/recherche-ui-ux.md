# Recherche UI/UX — Phyrexian Duplicator Web App

Recherche consultée le 13 décembre 2026. Cette synthèse s’appuie sur les recommandations publiques du W3C, de GOV.UK, de Nielsen Norman Group, de web.dev et de MDN. Les recommandations de design sont des hypothèses à valider avec les utilisateurs et des prototypes. Aucun essai utilisateur, audit WCAG ou benchmark de la future application n’a été réalisé à ce stade.

## Objectif et contexte

L’application aide à imprimer un deck MTG avec les impressions choisies. L’utilisateur peut importer une liste ou un lien, retrouver les tokens, comparer les éditions, choisir les faces et les exemplaires, puis générer un PDF A4. La version web doit préserver les fonctionnalités de l’application Windows 1.5.6 et privilégier la lisibilité et la qualité des images imprimées.

La direction visuelle demandée est Phyrexian : noir charbon, blanc os et rouge, avec accents mesurés et surfaces sobres. Prévoir un thème clair. Les couleurs exactes ne sont pas figées : mesurer les contrastes réels sur tous les états et les deux thèmes avant validation. Les images de cartes restent visuellement centrales et leurs originaux ne sont jamais modifiés pour accélérer l’interface.

## Sources et limites

Toutes les sources ci-dessous ont été consultées le 13 décembre 2026. Quand aucune date n’est indiquée sur la page consultée, elle est donnée comme non précisée ; elle ne doit pas être interprétée comme récente.

| Source | Date connue | Apport retenu |
| --- | --- | --- |
| [W3C, WCAG 2.2](https://www.w3.org/TR/WCAG22/) | Recommandation du 12 décembre 2024 | Référence pour clavier, contraste, focus, zoom, messages et cibles. |
| [W3C, dialogue modal ARIA](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | Date de mise à jour non précisée sur la page | Focus initial dans la fenêtre, séquence de tabulation, Échap et retour du focus au déclencheur. |
| [GOV.UK, récupérer les erreurs de validation](https://design-system.service.gov.uk/patterns/validation/) | Date de mise à jour non précisée sur la page | Préserver la saisie, expliquer l’erreur et comment la corriger, associer le message au champ. |
| [GOV.UK, vérifier ses réponses](https://design-system.service.gov.uk/patterns/check-answers/) | Date de mise à jour non précisée sur la page | Résumé modifiable avant une action finale ; ce modèle doit être adapté à un PDF plutôt qu’appliqué littéralement. |
| [NN/g, temps de réponse](https://www.nngroup.com/articles/response-times-3-important-limits/) | Publication 1993 | Repères historiques de perception, utiles comme heuristiques et non mesures du produit actuel. |
| [NN/g, attentes et interruptions](https://www.nngroup.com/articles/designing-for-waits-and-interruptions/) | Date non précisée ici | Lors des attentes longues, montrer l’étape, une progression crédible et les actions disponibles. |
| [web.dev, seuils des Core Web Vitals](https://web.dev/articles/defining-core-web-vitals-thresholds) | Publié le 21 mai 2020, mis à jour le 7 mai 2025 | Repères terrain pour chargement, interactivité et stabilité, au 75e percentile. |
| [web.dev, virtualisation des listes](https://web.dev/articles/virtualize-long-lists-react-window) | Date non précisée sur la page consultée | Limiter les éléments rendus pour les grandes listes ; préserver les interactions et tester les compromis d’accessibilité. |
| [MDN, élément image](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img) | Modifié le 7 décembre 2026 | Dimensions explicites et chargement différé pour limiter les sauts de mise en page. |
| [MDN, impression CSS](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Printing) | Date non précisée sur la page consultée | Distinguer présentation écran et impression ; ne suffit pas à lui seul à certifier un PDF physique. |

Ces sources se complètent : les critères WCAG sont testables, les guides de conception proposent des modèles adaptables et les repères NN/g sont des heuristiques. Aucune source ne démontre à elle seule qu’une palette ou une grille convient à notre public. Vérifier à nouveau les versions et les comportements des navigateurs avant réalisation.

## Parcours proposé

1. **Importer** — Deux entrées lisibles : coller une decklist ou un lien public, avec import de fichier. FR, EN et tokens sont visibles ; les réglages moins fréquents restent accessibles dans une section repliable. L’erreur indique la ligne ou le champ concerné et préserve le texte collé.
2. **Préparer** — Afficher progressivement les cartes prêtes, sans attendre tout le deck. Réunir recherche FR/EN, grille/liste, types, langues, extension, foil, full art, DPI et actions de quantité dans une barre lisible. Présenter les sections et compteurs, puis l’édition et la résolution de chaque carte. La qualité insuffisante mène à une action de comparaison explicite, sans changer l’édition de l’utilisateur.
3. **Imprimer** — Présenter le nombre de cartes et de pages, les visuels manquants ou à vérifier, le format A4, l’option recto verso et le dos. Les réglages peuvent être revus avant génération et le PDF ouvert ou téléchargé après succès.

Les états de chargement, vide, erreur et succès doivent avoir un libellé et une action appropriée. Les actions principales affichent du texte et une icône ; une icône seule dispose au minimum d’un nom accessible et d’une aide visible au focus. Une confirmation ne doit pas effacer une sélection sans que l’utilisateur comprenne la conséquence.

## Choix d’édition, grille et liste

La carte dans la grille présente le nom, l’édition, le coût de mana, le visuel, la quantité et les actions essentielles. Une liste compacte aide à parcourir un gros deck. Les titres très longs doivent rester contenus et leur nom intégral doit être accessible au focus et sur appareil tactile, pas seulement au survol.

La fenêtre de choix doit permettre de comparer les éditions, leurs langues et leur résolution, choisir chaque exemplaire, parcourir les faces et appliquer ou annuler. Sur grand écran, image et éditions peuvent se partager la largeur ; sur petit écran, elles se réorganisent sans supprimer d’action. Le survol enrichit l’aperçu mais toute information nécessaire existe aussi au clic, au clavier et au tactile.

La virtualisation est une piste pour les decks et éditions nombreux, pas une justification pour perdre le focus, la position, les valeurs saisies ou les choix par exemplaire. Préserver la sémantique de liste, prévoir une recherche intégrée et vérifier l’usage au clavier et avec lecteur d’écran. Tester aussi la navigation entre sections et le retour depuis la vue qualité.

## Progression, performance et qualité

- Montrer une réponse immédiate aux actions. Lorsqu’une opération est longue, afficher l’étape, les nombres réellement connus, un état indéterminé lorsque le total n’existe pas et une action d’arrêt lorsque possible. Une estimation de durée n’est affichée que si elle est raisonnablement fiable.
- Réserver l’espace des images avant leur arrivée, charger les miniatures visibles en priorité et préserver la grille pendant un changement d’édition. Les versions réduites servent à l’écran ; le PDF utilise l’original sélectionné.
- Utiliser comme repères terrain LCP ≤ 2,5 s, INP ≤ 200 ms et CLS ≤ 0,1 au 75e percentile. Ces seuils généraux ne remplacent pas les mesures produit : temps jusqu’à la première carte, temps total, recherche, ouverture d’une édition, défilement, mémoire, requêtes et génération PDF, avec cache vide et chaud.
- Mesurer 25, 100 et 250 cartes et une carte possédant plus de 2 000 éditions. Documenter appareil, navigateur, réseau, versions et limites ; comparer la même situation avant et après toute optimisation.
- Le DPI affiché provient des dimensions de l’original et de la taille officielle de la carte. Signaler les visuels insuffisants, proposer les autres éditions et préserver le choix jusqu’à confirmation.

## Accessibilité à valider

Viser WCAG 2.2 AA : navigation au clavier sans piège, focus visible et non masqué, texte redimensionnable, adaptation aux petites largeurs, étiquettes et messages d’erreur associés, information qui ne dépend pas seulement de la couleur, annonce pertinente de la progression. Le texte normal vise un contraste d’au moins 4,5:1 et les composants pertinents respectent aussi les exigences de contraste non textuel. Les cibles doivent respecter le minimum AA de 24 × 24 pixels CSS ou une exception applicable ; viser plus grand lorsque possible.

Les tests automatisés d’accessibilité sont un complément. Vérifier manuellement la navigation clavier, le zoom, le lecteur d’écran, les thèmes, les interactions tactiles et l’ouverture/fermeture du dialogue. Prévoir des tests utilisateurs sur l’import, la correction d’un visuel, le choix par exemplaire, la reprise d’un deck et l’impression recto verso.

## Questions à tester avant de figer l’interface

- Les utilisateurs comprennent-ils immédiatement la différence entre les langues de recherche, les filtres d’éditions et les choix déjà faits ?
- L’avertissement DPI indique-t-il clairement l’impact à l’impression et l’action possible ?
- La distinction entre miniature d’écran et image d’impression est-elle claire sans surcharge technique ?
- La reprise d’un deck et la conservation des images personnalisées sont-elles comprises ?
- Les commandes par exemplaire restent-elles efficaces pour plusieurs centaines d’éditions ?

Ces points orientent les maquettes et le plan 03. Ils restent ouverts jusqu’à la réalisation et aux tests ; cette recherche ne constitue pas un résultat empirique sur l’application web.
