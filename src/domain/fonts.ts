/** Les polices libres (OFL) proposées pour tout texte. Chacune ne se charge qu'une fois choisie. */
export const CARD_FONTS = {
  Philosopher: "philosopher",
  Newsreader: "newsreader",
  Almendra: "almendra",
  Cinzel: "cinzel",
  "Cinzel Decorative": "cinzel-decorative",
  "EB Garamond": "eb-garamond",
  "IM Fell English": "im-fell-english",
  MedievalSharp: "medievalsharp",
  UnifrakturMaguntia: "unifrakturmaguntia",
  "Uncial Antiqua": "uncial-antiqua",
  Metamorphous: "metamorphous",
  "Pirata One": "pirata-one",
  Oswald: "oswald",
  "Bebas Neue": "bebas-neue",
  Montserrat: "montserrat",
  Bangers: "bangers",
  Creepster: "creepster",
  Orbitron: "orbitron",
  "Great Vibes": "great-vibes",
} as const;
export type CardFont = keyof typeof CARD_FONTS;
export const isCardFont = (name: string): name is CardFont => Object.hasOwn(CARD_FONTS, name);
