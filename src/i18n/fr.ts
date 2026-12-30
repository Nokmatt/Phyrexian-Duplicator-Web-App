const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

export const fr = {
  duplicator: {
    listLabel: "Liste de cartes",
    listHint: "Une carte par ligne, en français ou en anglais. Exemple : 4 Sol Ring",
    prepare: "Préparer les visuels",
    results: "Cartes",
    empty: "Les cartes de la liste s'afficheront ici.",
    loading: "Recherche des cartes…",
    ready: (count: number) => plural(count, "carte prête", "cartes prêtes"),
    nothingToPrepare: "Aucune carte à préparer. Ajoutez au moins une ligne à la liste.",
    unavailable: "Scryfall ne répond pas. La liste est conservée : réessayez dans un instant.",
    missingTitle: "Cartes introuvables",
    problemsTitle: "Lignes non comprises",
    line: (line: number, text: string) => `Ligne ${line} : ${text}`,
    reasons: { quantity: "quantité entre 1 et 500", name: "nom absent" },
    quantity: "Quantité :",
  },
} as const;
