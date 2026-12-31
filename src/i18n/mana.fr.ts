import type { ManaWords } from "./mana.ts";

export const manaFr: ManaWords = {
  symbols: {
    W: "blanc",
    U: "bleu",
    B: "noir",
    R: "rouge",
    G: "vert",
    C: "incolore",
    S: "neigeux",
    L: "source légendaire",
    D: "pose de terrain",
    HW: "demi-blanc",
  },
  generic: (amount) => `${amount} ${amount === "0" || amount === "1" ? "générique" : "génériques"}`,
  life: "2 points de vie",
  or: "ou",
};
