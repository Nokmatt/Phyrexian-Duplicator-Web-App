# 51. Un PDF léger

Un PDF de 300 cartes différentes pèse 515 Mo, car chaque image est gardée telle quelle.

## Exigences

- E1: Dans « Personnalisé », une pastille « Fichier léger » enregistre les images PNG en JPEG de haute qualité, à la même définition. Les coins transparents deviennent blancs, comme le papier.
- E2: Sans elle, rien ne change : l'image d'origine reste intacte. Massicot n'est pas concerné.
- E3: Le réglage reste après un rechargement. Le changer rend périmé un PDF déjà prêt.
- E4: Un JPEG d'origine n'est jamais recompressé.
- E5: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Critères d'acceptation

Chaque exigence E a un test nommé. Le poids et la durée se mesurent avant et après.
