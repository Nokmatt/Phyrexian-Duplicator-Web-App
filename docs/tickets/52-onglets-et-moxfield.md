# 52. Travail qui continue d'un onglet à l'autre, et liens Moxfield

## Objectif

Changer d'onglet du site n'arrête ni la préparation des visuels, ni la création du PDF. Un lien Moxfield se lit sur le PC.

## Exigences

- E1: Le PDF se crée hors de la page (`src/app/pdf-store.ts`). Dans Vault, Incubator et Augur, la barre montre où il en est, puis « PDF prêt ». Un seul fichier est téléchargé.
- E2: La préparation et la lecture des éditions continuent aussi. Le temps écoulé compte depuis le début du travail, pas depuis l'affichage de la barre.
- E3: Le PDF s'arrête depuis n'importe quel onglet. Ouvrir un autre deck arrête le PDF de l'ancien.
- E4: Sur un PC où l'application Python est installée, l'aide lui demande le deck Moxfield : une seule demande, faite par cette application, sous son propre nom. Les variables `FOUNDRY_PYTHON` (interpréteur) et `FOUNDRY_PYTHON_APP` (dossier de l'application) l'activent. Aucun chemin n'est écrit dans ce dépôt.
- E5: En ligne, l'application Python n'est jamais lancée. Moxfield refuse les hébergeurs : ce refus n'est pas contourné.
- E6: Après un refus, un lien ouvre le deck sur Moxfield et « Coller la liste » reprend la liste copiée, puis la prépare.

## Limites connues

- Un téléphone peut suspendre le site quand il passe en arrière-plan : le travail reprend au retour.
- Sans clé donnée par Moxfield, le site en ligne ne peut pas lire ses liens.
