# 50. Un dos personnalisé

## Exigences

- E1: En recto verso, la personne choisit une image de son appareil comme dos (PDF-08). Les cartes à une seule face la reçoivent, dans l'aperçu et dans le PDF.
- E2: PNG, JPEG et WebP sont acceptés. L'image est remise droite, recadrée au centre au format d'une carte, sans être déformée. Un fichier illisible ou de plus de 20 Mo est refusé avec une phrase claire, et le dos d'avant reste.
- E3: Le dos reste après un rechargement. « Reprendre le dos classique » le retire. Reset le retire aussi.
- E4: L'image ne quitte jamais l'appareil.
- E5: `pnpm check` réussit. Aucun test présent n'est retiré ni affaibli.

## Critères d'acceptation

Chaque exigence E a un test nommé.
