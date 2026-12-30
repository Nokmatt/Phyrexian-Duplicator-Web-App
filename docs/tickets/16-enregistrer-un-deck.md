# 16. Enregistrer un deck sur cet appareil

## Objectif

Fermer la page ne fait plus perdre son travail.

## Exigences

- E1: Le travail en cours revient après un rechargement : liste, cartes et quantités, sans nouvelle requête à Scryfall.
- E2: Chaque changement est enregistré en moins d'une seconde.
- E3: Une écriture interrompue laisse la dernière version complète intacte.
- E4: L'écran dit « Enregistré sur cet appareil » ou « Non enregistré », jamais autre chose que la réalité.
- E5: Si le stockage est refusé ou plein, le site marche encore et le dit.
- E6: `pnpm check` réussit. Aucun test existant n'est retiré ni affaibli, sauf ceux nommés ici.

## Fichiers

À créer ou modifier : `src/domain/project.ts`, `src/adapters/project-store.ts`, `src/app/deck-store.ts`, `src/ui/SaveStatus.tsx`, `src/i18n/fr.ts`, `src/i18n/en.ts`, `tests/project-store.test.ts`, `e2e/project.spec.ts`.
Ne pas toucher : le PDF et la recherche des cartes.

## Décisions déjà prises

- IndexedDB avec `idb`, déjà installé. Base `phyrexian-foundry`, version 1, tables `revisions` et `projects`.
- Écrire la nouvelle révision puis changer le pointeur du projet dans une même transaction. Garder les deux dernières révisions.
- Un numéro croissant empêche une écriture en retard de remplacer une plus récente.
- Ce qui est relu est validé avec Valibot et porte `version: 1`. Une donnée illisible est signalée et gardée, jamais effacée.
- Deux onglets : `BroadcastChannel` prévient que le deck a changé ailleurs et propose de recharger. Rien n'est écrasé sans accord.
- Les images ne sont pas enregistrées dans ce ticket.

## Critères d'acceptation

Chaque exigence E a une preuve : un test nommé, ou une commande avec son résultat.

## Plan de test

1. Normal : préparer, changer une quantité, recharger → même état, aucune requête.
2. Limite : deux changements rapides → le dernier gagne.
3. Erreur : stockage refusé ; donnée abîmée ; quota atteint.
4. Deux onglets : le second est prévenu.

## Remise

Fichiers modifiés, dernières lignes de `pnpm check`, et ce qui n'a pas pu être vérifié. Fermer les serveurs lancés pour les essais.
