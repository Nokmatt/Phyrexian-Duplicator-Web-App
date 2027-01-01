# 109. Firefox : le brouillon relu s'ajoute au deck, et deux onglets respectent l'écart

- E1 : Après un rechargement, une carte avec illustration s'ajoute au deck. Avant, Firefox répondait souvent « Le navigateur n'a pas pu garder cette carte » : l'image relue restait liée au stockage et ne se lisait plus. Elle est maintenant copiée en mémoire.
- E2 : Deux onglets n'interrogent plus Scryfall au même instant. Firefox montre aux autres onglets l'heure gardée avec un léger retard : le tour est gardé 100 ms après chaque demande, comptées dans la pause. L'écart reste de 550 ms.
