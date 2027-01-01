# 93. Traduire une carte sans version française

- E1 : `translateCardText` rend le nom, le type, le texte et l'ambiance en français, avec la source, ou `null` si personne n'a pu traduire.
- E2 : Le traducteur du navigateur passe d'abord, rien ne quitte alors l'appareil. Sinon, MyMemory : une ligne à la fois, 500 octets au plus, arrêt dès la limite du jour, jamais de contournement.
- E3 : La ligne de type et les capacités viennent d'un lexique tiré des cartes françaises imprimées. Le reste est ramené au vocabulaire des cartes.
- E4 : Symboles, retours à la ligne et italiques intacts. Une ligne où l'un d'eux se perd reste en anglais.
- E5 : La page Confidentialité dit ce qui est envoyé. MyMemory annonce garder les textes reçus : l'écran doit le dire avant l'envoi.

Conditions lues le 1er janvier 2027 : https://mymemory.translated.net/terms-and-conditions (5000 caractères par jour sans compte).
