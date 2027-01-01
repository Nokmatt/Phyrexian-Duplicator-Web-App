# 63. Vault : tout sauvegarder, tout restaurer

Les decks et les cartes à soi n'existent que dans ce navigateur. On peut exporter un deck à la fois, mais ni tout garder d'un coup, ni tout remettre sur un autre appareil.

## Exigences

- E1: Un bouton « Tout exporter », à côté d'« Importer », enregistre tous les decks lisibles et toutes les cartes à soi, même celles qu'aucun deck n'utilise, dans un seul fichier : `Phyrexian Foundry 2027-01-31.json`, à la date locale du jour. Sans deck ni carte, le bouton n'est pas là.
- E2: « Importer » reconnaît seul ce fichier, un deck exporté seul, et une carte exportée seule. Les deux premiers marchent comme décrit ici et comme aujourd'hui ; une carte seule rejoint « Tes cartes ».
- E3: Rien n'est écrasé ni doublé. Un deck au contenu déjà présent est ignoré. Un deck au nom déjà pris mais au contenu différent est ajouté avec le mot « copie ». Une carte dont le numéro est déjà là est ignorée. Importer deux fois le même fichier n'ajoute rien la seconde fois.
- E4: Une phrase (`role="status"`) dit combien de decks et de cartes ont été ajoutés, et combien étaient déjà là. Singulier et pluriel corrects.
- E5: Tout est lu et vérifié avant la première écriture. Une ligne abîmée, une version inconnue, un fichier de plus de 2 Go, ou un total de plus de 200 decks : une phrase claire, à la place habituelle des messages de Vault, et rien n'est changé. Si la place manque en cours d'écriture, la phrase dit ce qui a été ajouté.
- E6: Une barre (`LoadingBar`, vrai pourcentage, `detail` avec le nom en cours) pendant l'écriture et pendant la lecture. Les boutons « Importer » et « Tout exporter » sont inactifs pendant ce temps.
- E7: Textes en français et en anglais, aucun débordement à 320 px, aucun défaut axe, boutons d'au moins 44 px sur téléphone.

## Format

Une ligne par objet, comme un deck exporté aujourd'hui avec ses cartes : d'abord `{"vault":1,"savedAt":"…","decks":2,"creations":3}`, puis une ligne par deck (`serializeExport`), puis une ligne par carte (le format de `withCreations`). Les deux nombres servent à voir un fichier coupé : s'ils ne correspondent pas, le fichier est refusé.

## Fichiers

Un nouveau `src/adapters/vault-file.ts` (écriture, lecture, vérification), chargé à la demande depuis `LibraryPage.tsx`. `project-store.ts` et `creations.ts` peuvent recevoir de petites fonctions exportées, sans changer celles qui existent. `src/i18n/fr.ts`, `src/i18n/en.ts`. Essais nouveaux : `tests/vault-file.test.ts`, `e2e/vault-backup.spec.ts`.

Ne touche pas à `SceneForm.tsx`, `IncubatorPage.tsx`, `scene-painter.ts`, `src/workers/`, `aide/` : un autre travail y est en cours.

## À savoir

- `isSameDeck` compare deux contenus, `importDeck` ajoute déjà « copie » : réutilise-les.
- `importCreations` ignore en silence une ligne abîmée : ici, il faut vérifier avant d'écrire.
- Un deck ou une carte que l'import refuserait n'entre pas dans le fichier, et la phrase le dit : sinon, une seule ligne rendrait toute la sauvegarde inutilisable.
- 300 Mo ne suffiraient qu'à quelques dizaines de cartes : le fichier se lit ligne par ligne, jamais en un seul texte.
- Une carte peut peser plusieurs Mo : construis le fichier par morceaux dans un `Blob`, sans tout recopier en mémoire à chaque ligne.
- Le deck en cours, non enregistré dans Vault, n'est pas dans la sauvegarde : l'écran le dit s'il existe et n'est pas enregistré (`isInLibrary`).
- Aucun paquet ajouté. Le poids à l'ouverture reste sous 150 ko (148,3 aujourd'hui) : rien de nouveau dans le premier chargement hors des textes.

## Critères d'acceptation

Un essai par exigence. L'essai principal : deux decks et deux cartes, dont une hors deck, exportés puis importés dans un second contexte vide ; tout y est, images comprises, octet pour octet ; un second import annonce 0 ajout. `pnpm check` réussit, aucun test présent retiré ni affaibli.
