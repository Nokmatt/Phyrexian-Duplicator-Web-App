# Contrats de domaine et états

Ces contrats décrivent le comportement attendu entre interface web, service métier, adaptateurs et moteur d’export. Ils sont indépendants du protocole et de l’hébergement ; ils cadrent les plans 02 à 04. Le socle Pydantic réside dans `backend/app/contracts.py` et ses champs implémentés font foi pour l’état actuel. Une première API locale de préparation est disponible ; les opérations effectivement implémentées et leurs limites sont détaillées dans `docs/moteur-sources-images.md`. Les capacités décrites ci-dessous restent aussi des objectifs pour les étapes suivantes. Versionner le format public au moment de son implémentation et maintenir les règles ci-dessous lors des évolutions.

## Identités et données du deck

- **Deck** : identifiant stable, nom utilisateur, source d’import et ses références, entrées ordonnées, tokens, options préparées, couverture facultative et version de sauvegarde. Séparer son identité de celle d’une opération de recherche ou d’export.
- **Entrée** : identifiant stable dans le deck, nom fourni et nom de recherche, rôle (`commander`, deck ou token), quantité entière et position d’origine. Un commandant est identifié par une source ou section explicite ; ne pas le déduire par sa position.
- **Impression** : identifiant de source, fournisseur, identité de carte, nom, langue, extension, numéro, type, métadonnées et faces. Les identifiants doivent distinguer des impressions différentes et les sources ; deux objets portant le même nom ne sont pas forcément la même carte.
- **Face** : identité/indice stable, dimensions réelles et références d’image lorsqu’elles existent. Prévoir des impressions à une ou plusieurs faces, des images communes et des fichiers distincts. Aucune hypothèse de nom ne doit écraser une face.
- **Exemplaire** : chaque exemplaire imprimable d’une entrée référence une impression et une sélection de face(s). L’édition d’un exemplaire ne modifie pas les autres sans action explicite. Changer la quantité doit préserver autant de choix existants que possible, selon le comportement desktop et les tests de parité.
- **Token** : entrée distincte avec identité et relation(s) aux cartes lorsqu’elles sont connues, quantité et choix par exemplaire. Les données de relation manquantes doivent rester distinguées d’une absence certaine de token.
- **Image** : distinguer ressource originale distante ou personnalisée et miniature d’écran. Conserver fournisseur, format, identité de ressource, dimensions et état de validation ; les caches et traitements ne modifient pas silencieusement la source sélectionnée. L’original sélectionné, pas une miniature, alimente le PDF.
- **Résolution** : calculée à partir de la taille effective de l’image et des dimensions d’impression. Un DPI absent, en cours de mesure ou en erreur ne doit jamais être représenté comme une valeur mesurée. La qualité insuffisante et les alternatives sont des informations, non une autorisation de changer la sélection.

## Suivi incrémental et consultation des éditions

Les routes suivantes sont relatives à `/api/preparations/{job_id}`. Les clients sans curseur ni en-tête de modification conservent les réponses complètes.

| Appel | Réponse et usage |
| --- | --- |
| `GET ?since=N` ou en-tête `X-Deck-Since: N` | `N` est le nombre d’entrées déjà reçues pour ce travail. Lire `cursor` pour la prochaine demande. `published` compte les entrées publiées. Un lot contient au plus 24 nouvelles entrées, avec l’impression choisie et les images mesurées. Les compteurs, les problèmes et les noms en attente restent disponibles. |
| `GET /index` | À la fin du travail, remplacer les entrées provisoires par cet index complet des champs nécessaires à la recherche, aux filtres, aux choix par exemplaire et à la navigation. Inclut les liens tardifs entre tokens et producteurs. |
| `GET /entries/{index}/candidates` | Liste détaillée pour le sélecteur d’édition, avec la source, le format et la disponibilité d’un aperçu. |
| `GET /entries/{index}/printings/{id}/thumbnail` | Aperçu officiel Scryfall, séparé du cache des originaux. Une réponse 404 indique une miniature indisponible. Les éditions sans miniature indépendante empruntent le parcours d’origine. |
| Modifications avec `X-Deck-Changes: 1` | Quantité, sélection et retrait renvoient les identifiants modifiés dans `changed` et leurs entrées actualisées dans `entries`. Le reste du deck reste en place. |

Le curseur ne passe jamais d’un travail à un autre. Une réponse tardive de l’ancien travail ne doit pas écraser le nouveau. Les lignes publiées restent immuables pendant le calcul. Le serveur réunit les références des tokens dans l’ordre du deck. Quand il complète une entrée de token, il remplace la ligne entière. Les originaux et leurs URI restent côté serveur pour la mesure et l’export. Le navigateur ne déduit aucun DPI d’une image réduite.

## Import et préparation

L’interface soumet une seule source (texte, fichier ou URL supportée), les langues et l’option tokens. L’import renvoie les entrées ordonnées et des erreurs exploitables à la ligne ou à la source. Une opération de préparation fournit un identifiant et des événements corrélés à cette opération : étape, état, unité et compteurs lorsque le total est connu. Les étapes peuvent produire progressivement les cartes et leurs variantes ; les erreurs par carte restent visibles.

Un traitement a des états distinguant au minimum en attente, en cours, terminé, arrêté et échoué. L’annulation est demandée explicitement ; elle ne doit pas être présentée comme effective avant confirmation. Toute nouvelle préparation possède sa propre identité pour éviter qu’un événement tardif ne modifie un deck ou une sélection ultérieure. La reprise préserve les choix utilisateur déjà confirmés et signale les ressources impossibles à retrouver.

Les options de préparation forment un instantané propre à l’opération. Modifier les paramètres destinés à une préparation future n’altère pas celle qui est affichée. Les filtres d’affichage ou d’éditions ne changent pas la sélection confirmée ; une recherche de meilleure qualité peut proposer une alternative, sans l’imposer.

## Sauvegarde et compatibilité

La sauvegarde contient les identités et quantités, tokens, sélections par exemplaire et par face, les options nécessaires à la reprise, la couverture et les références d’images personnalisées. Un export portable regroupe les ressources personnalisées requises et un manifeste versionné ; aucun chemin local absolu ne doit être considéré comme transportable. Les ressources manquantes ou invalides sont signalées avant que le travail en cours soit remplacé.

La migration importe les JSON desktop `version: 1` et leur répertoire `<nom>_assets`. Le lecteur desktop actuel valide les champs et résout les références `custom-asset:` avant utilisation (`src/app/deck_session.py`). Conserver les quantités, face(s), impressions de chaque exemplaire, tokens, couverture et dos. Tester les variantes anciennes, les caractères spéciaux, les fichiers absents et les sauvegardes interrompues. Le format web peut évoluer, mais doit déclarer sa version et conserver une voie d’import documentée.

## Export PDF

La demande d’export capture un instantané cohérent du deck, des quantités, des impressions et des faces par exemplaire, ainsi que du choix recto/verso, du dos et du nom de fichier. La progression et l’annulation suivent l’identité propre à l’export. Le résultat indique explicitement succès avec document téléchargeable, arrêt ou échec avec raison ; un document incomplet ne doit pas être présenté comme réussi.

Le moteur doit utiliser les originaux vérifiés retenus et bloquer l’export si une image obligatoire manque. Les avertissements de faible définition doivent être présentés avant confirmation. Préserver les dimensions A4, carte **63,5 × 88,9 mm**, grille **3 × 3**, espacement **0,508 mm**, marques de coupe et recto verso aligné sur le bord long. Les dimensions et le rendu effectif sont vérifiés dans les tests PDF ; la fidélité physique dépend aussi d’une impression à 100 % et du réglage de l’imprimante.

## Cache, erreurs et confidentialité

Les métadonnées et images sont mises en cache avec des identités cohérentes et des contrôles de validité. Reprise partielle, limitation des requêtes, 429 et `Retry-After` ne doivent pas produire une image corrompue ni une substitution silencieuse. Les opérations concurrentes sur une même ressource doivent être coordonnées. La suppression des caches ne doit pas détruire une sauvegarde ou les fichiers personnalisés de l’utilisateur.

Les adaptateurs fournissent des erreurs typées et descriptibles : source indisponible, entrée invalide, accès refusé ou limité, image indisponible, sauvegarde illisible et export impossible. L’interface montre quoi faire, tout en gardant les détails techniques dans un journal accessible. Ne pas exposer secrets, données de session ou chemins internes. Les URLs entrantes, redirections et fichiers importés sont contrôlés côté service.

## Portée de cette fondation

La préparation, la persistance locale et l’export PDF sont disponibles. Voir les [contrôles du plan 04](validation-plan-04.md) et les [limites de validation](validation-plan-05.md). La mise en production reste à définir.
