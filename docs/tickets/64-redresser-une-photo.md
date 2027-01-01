# 64. Incubator : redresser la photo d'une vraie carte

## Exigences

- E1: Après avoir choisi une image, « Redresser la photo » affiche quatre poignées sur les coins de la carte. Le site propose leur place quand la carte se détache du fond ; la personne corrige au doigt, à la souris ou avec les flèches.
- E2: « Mettre à plat » rend la carte vue de face, au format d'une carte. Sa taille suit la photo, 600 DPI au plus : rien n'est inventé, et la pastille dit la vraie finesse.
- E3: Des coins croisés ne s'appliquent pas, avec une phrase. « Garder l'image comme avant » ne change rien.

## Décisions

- Tout se passe dans le navigateur : la photo ne part nulle part.
- Aucune lecture automatique du texte de la photo : pour reprendre une carte connue, voir le ticket 62.
