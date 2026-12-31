# 46. Retrouver un deck dans Vault, et son PDF

## Exigences

- E1: Dans Vault, à partir de six decks, un champ cherche par nom, sans casse ni accents, et un choix trie par date ou par nom.
- E2: Sans résultat, une phrase le dit et un bouton efface la recherche. Le nombre affiché suit la recherche.
- E3: Un deck qu'on vient d'enregistrer, de copier ou d'importer reste visible : la recherche s'efface.
- E4: Le fichier PDF porte le nom du commandant quand la liste en a un, sinon « phyrexian-foundry.pdf ». Les caractères interdits par Windows sont retirés.
- E5: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Critères d'acceptation

Chaque exigence E a un test nommé.
