# 22. Prendre l'édition demandée en français

## Objectif

Une liste qui précise l'édition sort en français quand ce même tirage existe en français.

## Exigences

- E1: Extension et numéro écrits : le tirage français de la même extension et du même numéro est pris, sinon l'anglais.
- E2: Extension seule : un tirage français de cette extension est pris, haute qualité puis plus récent.
- E3: Une autre extension ou un autre numéro ne remplace jamais le tirage demandé.
- E4: Recherches groupées par 10, sans requête par carte.
- E5: `pnpm check` réussit. Un seul test change : il comptait deux requêtes, il en faut maintenant trois.
