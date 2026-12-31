# 47. PDF plus rapide et plus solide

## Exigences

- E1: Quatre images au plus se téléchargent en même temps. Le PDF garde le même contenu, dans le même ordre.
- E2: Une coupure passagère (réseau, réponse 429 ou 5xx) se retente deux fois avant d'abandonner. Une image absente (404) n'est pas retentée.
- E3: Quand une image manque, le message nomme la carte. Il n'y a jamais de PDF incomplet.
- E4: Arrêter la création arrête aussi les téléchargements.
- E5: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Critères d'acceptation

Chaque exigence E a un test nommé. Le gain se mesure avant et après.
