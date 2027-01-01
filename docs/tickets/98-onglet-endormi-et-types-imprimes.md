# 98. Un onglet endormi ne bloque plus Scryfall, et les types s'écrivent comme sur les cartes

- E1 : Une page endormie, ou rechargée, qui garde le tour de Scryfall le perd après 3 s sans mouvement. Avant, les autres pages attendaient sans fin.
- E2 : Les demandes restent espacées de 550 ms entre onglets ; un seul onglet reprend le tour à la fois.
- E3 : La ligne de type traduite suit les cartes françaises imprimées : « Créature légendaire : humain et ninja », « Créature-artefact-jeton : construction ». Scryfall écrit « — » depuis 2024, les cartes gardent « : ».
- E4 : 58 sous-types de plus, lus sur des cartes françaises ou dans le texte de celles qui créent un jeton. Les sous-types sans carte française connue restent en anglais.
