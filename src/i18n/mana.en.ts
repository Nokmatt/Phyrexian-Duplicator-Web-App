import type { ManaWords } from "./mana.ts";

export const manaEn: ManaWords = {
  symbols: {
    W: "white",
    U: "blue",
    B: "black",
    R: "red",
    G: "green",
    C: "colorless",
    S: "snow",
    L: "legendary source",
    D: "land drop",
    HW: "half white",
  },
  generic: (amount) => `${amount} generic`,
  life: "2 life",
  or: "or",
};
