# Moteur de préparation : état du plan 02

## Opérations locales

Lancer le backend comme indiqué dans le README puis consulter `/docs` pour les schémas. Le moteur ne dépend pas de Tkinter. Les opérations suivantes sont disponibles :

- `POST /api/preparations` accepte `kind` (`text` ou `url`), `source`, `languages` (`fr`, `en`) et `include_tokens`. La réponse `202` contient `job_id`. Les URL acceptées correspondent aux decks publics pris en charge de Moxfield, Archidekt et EDHREC.
- `GET /api/preparations/{job_id}` retourne l’état (`queued`, `running`, `complete`, `cancelled`, `failed`), l’étape, ses compteurs, les entrées déjà publiées et les avertissements. Le total est `null` tant qu’il est inconnu. L’interface peut interroger régulièrement cette route ; il n’y a pas de flux SSE à ce stade.
- `POST /api/preparations/{job_id}/cancel` demande l’arrêt ; l’état ne passe à `cancelled` qu’après observation de la demande par le traitement. Un appel fournisseur déjà en cours doit d’abord rendre la main.
- `POST /api/preparations` accepte aussi `resume_from` pour une opération achevée ou arrêtée portant sur la même source. Les sélections déjà présentes sont reprises lorsqu’elles restent disponibles. Les opérations ne sont conservées qu’en mémoire, jusqu’à l’arrêt du serveur ; la sauvegarde durable appartient au plan 04.
- `POST /api/preparations/{job_id}/entries/{index}/printings/{printing_id}/images` charge les originaux des faces d’une impression déjà associée à la carte. `PUT /api/preparations/{job_id}/entries/{index}/selections` enregistre une sélection par exemplaire, avec `face_mode` (`both`, `face1` ou `face2`).
- `GET /api/preparations/{job_id}/images/{asset_id}` sert l’original ; le suffixe `/thumbnail` sert une miniature distincte. Les identifiants sont limités aux ressources déjà associées à l’opération.
- `POST /api/images/custom` reçoit les octets d’une image personnalisée et en vérifie le format et la taille. L’association de cette image à une sélection ainsi que son transport dans une sauvegarde restent à réaliser aux plans 03 et 04.

Les impressions exposent les données des fournisseurs, notamment les identifiants, langues et URI. Les images sélectionnées indiquent leurs dimensions réelles et le DPI calculé à la taille d’une carte Magic. Il s’agit d’une première interface interne : stabiliser et versionner explicitement ses schémas avant une utilisation publique. Les téléchargements peuvent être partiels ; consulter les avertissements plutôt que supposer qu’une recherche ou une image a réussi.

## Cache, qualité et limites

Le cache par défaut est `.cache/phyrexian/`, configurable avec `PHYREXIAN_CACHE_DIR`. Les métadonnées et les originaux réutilisables sont séparés des images personnalisées. Les images distantes sont validées avant publication, téléchargées dans des fichiers partiels et reprises par HTTP quand le serveur fournit un validateur adéquat. Les accès simultanés à une même ressource sont coordonnés **dans un même processus** ; un déploiement multiprocessus nécessite une coordination supplémentaire. Les originaux ne sont ni redimensionnés ni remplacés par des miniatures dans le cache.

Les fournisseurs peuvent refuser ou limiter les requêtes. Les recherches Scryfall sont espacées, les réponses 429 et `Retry-After` sont prises en compte et les images différées remontent un avertissement. L’arrêt est coopératif et ne coupe pas instantanément une requête ou un délai déjà en cours. Les hôtes des imports, des métadonnées et des images sont limités. Leurs adresses DNS sont contrôlées et la connexion est épinglée à une adresse publique vérifiée ; cela ne constitue pas un audit complet de sécurité. Avant une exposition publique, il faut notamment une authentification, des limites de ressources, une persistance adaptée, des règles CORS et une revue de sécurité des accès réseau. Les droits d’utilisation des images restent à vérifier.

**Trafic Scryfall :** ce premier moteur reprend les recherches par carte de la version desktop et sert à valider la parité, avec cache et limitation. La [documentation Scryfall sur les blocages](https://scryfall.com/docs/faqs/i-m-having-trouble-accessing-the-scryfall-api-or-i-m-blocked-17) recommande les données en masse pour les grands volumes et déconseille les recherches excessivement redondantes. Il ne faut donc pas considérer ce fonctionnement comme validé pour un service public ou des préparations simultanées à grande échelle. Mesure ponctuelle du descripteur `all_cards` le 12 décembre 2026 : `compressed_size` de 408 320 440 octets ; le fichier lui-même n’a pas été téléchargé. Étudier un index partagé et sa fraîcheur avant mise en production.

## Vérifications réalisées

Les tests automatisés simulent les fournisseurs et vérifient notamment import, pagination, langues, faces, cache, annulation et choix par exemplaire. Un essai réel ciblé sur `1 Sol Ring` en anglais, avec un cache temporaire, a trouvé 239 impressions en 4,74 s et chargé une image PNG de 744 × 1 040 pixels, soit environ 297 DPI. Un autre essai réel via l’API de préparation, toujours avec un cache temporaire, s’est terminé en 2,16 s et a servi l’original de 1 070 870 octets en HTTP 200. Ces deux mesures ponctuelles ne constituent pas un benchmark de deck complet ni une garantie de temps. Les imports de plusieurs decks publics ont aussi été vérifiés auprès des sources ; ils ne constituent pas une comparaison exhaustive de toutes les impressions ou de tous les tokens avec l’application desktop.

L’interface de préparation, l’ajout manuel interactif et la génération PDF ne sont pas encore réalisés. La preuve finale de qualité d’impression exige de tester l’export PDF à venir sur les originaux sélectionnés et de contrôler les dimensions produites.
