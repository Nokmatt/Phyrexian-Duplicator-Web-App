# 53. Deux onglets du site préparent en même temps

Chaque onglet espace ses demandes à Scryfall de son côté. Deux onglets dépassent donc ensemble la limite, et une recherche échoue avec « Scryfall ne répond pas ».

## Exigences

- E1: Les demandes à `api.scryfall.com` de tous les onglets partent l'une après l'autre, avec la même pause de 550 ms. L'attente et le départ se font dans un verrou `navigator.locks` nommé `scryfall`. L'heure de la prochaine demande est partagée par `localStorage`. Le verrou est rendu dès que la demande est partie : on n'attend pas la réponse dedans.
- E2: Sans `navigator.locks` ou sans `localStorage` (absent, plein ou refusé), tout marche comme aujourd'hui, dans un seul onglet. Une heure enregistrée illisible ou trop lointaine ne fait jamais attendre plus de 550 ms.
- E3: Une coupure du réseau est réessayée 2 fois au plus, après 1 s puis 3 s. Ensuite, le message d'échec actuel s'affiche. Chaque nouvel essai reprend sa place dans la file.
- E4: Sur une réponse 429, la pause suit `Retry-After` s'il est lisible (en secondes, entre 1 et 60), sinon 30 s. Un seul nouvel essai, comme aujourd'hui. Les erreurs 5xx ne sont pas réessayées.
- E5: Un arrêt (`AbortSignal`) libère aussitôt la place dans la file, pendant l'attente du verrou comme pendant une pause, et garde son erreur d'origine.
- E6: Aucun changement d'écran ni de texte, aucun paquet ajouté. `pnpm check` réussit. Aucun test présent n'est modifié, retiré ni affaibli.

## Fichiers

`src/adapters/scryfall.ts` (`createClient`, déjà utilisé par les éditions, les types et les jetons), `tests/scryfall.test.ts`, et un nouveau `e2e/two-tabs.spec.ts`. Rien d'autre : ni `src/ui`, ni `src/app`, ni `aide/`.

## À savoir

- Node a aussi `navigator.locks` : les tests présents comptent les attentes, leur nombre ne doit pas changer.
- Les délais passent par l'option `wait` : aucun test n'attend pour de vrai.

## Critères d'acceptation

Chaque exigence E1 à E5 a un test Vitest nommé, avec un faux verrou et un faux stockage. Un essai Playwright ouvre deux pages du même contexte, prépare une liste dans chacune en même temps, note l'heure de chaque demande à Scryfall (simulé) et vérifie au moins 500 ms entre deux demandes, toutes pages confondues.
