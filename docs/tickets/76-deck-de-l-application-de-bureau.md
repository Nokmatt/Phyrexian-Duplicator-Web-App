# 76. Ouvrir un deck de l'application de bureau

« Importer », dans Vault, accepte aussi le fichier `.json` d'un deck enregistré par l'application de bureau.

- E1 : Noms, quantités, groupes, éditions, langues, visuel de chaque exemplaire et faces choisies reviennent. Le fichier contient déjà les éditions : rien n'est demandé au réseau.
- E2 : Le deck prend le nom du fichier. Un nom déjà pris donne une copie, comme pour tout import.
- E3 : Les images de la personne sont dans un dossier à part, pas dans ce fichier. Le visuel officiel les remplace s'il existe, sinon la carte est à créer. Une phrase dit combien de cartes sont concernées, et si le dos personnalisé manque.
- E4 : Un fichier abîmé, ou de plus de 250 Mo, est refusé sans rien changer.

Hors du ticket : le dossier d'images et l'archive ZIP.
