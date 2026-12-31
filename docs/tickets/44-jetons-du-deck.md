# 44. Ajouter les jetons du deck

## Objectif

Un bouton trouve les jetons que créent les cartes du deck et les ajoute à la liste, comme dans l'application de bureau.

## Exigences

- E1: « Ajouter les jetons » apparaît quand les cartes sont prêtes et que la liste n'a pas changé depuis.
- E2: Il trouve les jetons, emblèmes, donjons et cartes d'aide (« The Monarch ») liés aux cartes du deck, de la réserve et du commandant. Les listes de contrôle (« Checklist ») sont ignorées.
- E3: Chaque jeton différent est ajouté une fois, en un exemplaire, dans une section « Tokens » de la liste, avec son extension et son numéro. Deux jetons de même nom mais différents sont ajoutés tous les deux.
- E4: Un jeton déjà dans le deck n'est pas ajouté à nouveau. Une deuxième demande n'ajoute rien, et l'écran le dit.
- E5: L'image française de Wizards est prise quand elle existe, comme pour une carte sans extension écrite.
- E6: Les autres cartes gardent leur visuel et leur quantité.
- E7: Une barre montre l'avancement. Une panne donne une phrase claire, et la liste ne change pas.
- E8: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Décisions déjà prises

- Le lien vient de `all_parts` chez Scryfall, par groupes de 75, par `oracle_id` : les tirages français ne l'ont pas toujours.
- La liste reste la seule source du deck : les jetons s'y écrivent, puis la liste est préparée.

## Critères d'acceptation

Chaque exigence E a un test nommé.
