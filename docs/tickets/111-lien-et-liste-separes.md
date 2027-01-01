# 111 — Un champ pour le lien, un champ pour la liste

- E1 : le Duplicator a deux champs : « Lien d'un deck » et « Liste de cartes ». Lire un lien remplit la liste et prépare les cartes. L'ancienne liste se reprend d'un clic.
- E2 : un lien collé dans la liste passe dans son champ. Un lien inconnu, ou celui d'un deck précis d'EDHREC, a sa phrase.
- E3 : EDHREC : un commandant ou la page de ses decks donne son deck moyen.
- E4 : en ligne, une aide endormie a 90 s pour répondre, et un deuxième essai repart vraiment.
- E5 : Moxfield : le serveur lit la clé secrète `MOXFIELD_KEY`, donnée par Moxfield et collée chez l'hébergeur. Soit le nom (« User-Agent ») donné au site, soit un en-tête « Nom: valeur ». Elle ne part que vers Moxfield, une demande par seconde au plus. Sans clé, le refus de Moxfield est respecté et l'écran dit comment copier la liste.
- E6 : un lien refusé n'arrête pas les cartes qui se préparent.
