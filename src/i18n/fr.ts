const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** Forme des textes affichés : chaque langue fournit ces clés, avec des chaînes libres. */
export type Texts = {
  layout: {
    brand: string;
    skip: string;
    navigation: string;
    duplicator: string;
    slogans: { duplicator: string; incubator: string; augur: string };
    incubator: string;
    incubatorSoon: string;
    augur: string;
    augurSoon: string;
    notFound: string;
    backHome: string;
    useTheme: { light: string; dark: string };
    unofficial: string;
    switchLanguage: string;
    languageFailed: string;
    legalNav: string;
    legalLoading: string;
    legalFailed: string;
    legal: {
      conditions: string;
      mentions: string;
      confidentialite: string;
      cookies: string;
      propriete: string;
      credits: string;
      contact: string;
    };
  };
  duplicator: {
    listLabel: string;
    listHint: string;
    prepare: string;
    results: string;
    empty: string;
    loading: string;
    ready: (count: number) => string;
    nothingToPrepare: string;
    unavailable: string;
    missingTitle: string;
    fallbackTitle: string;
    fallbackNote: string;
    problemsTitle: string;
    line: (line: number, text: string) => string;
    reasons: { quantity: string; name: string };
    quantity: string;
    quantityLabel: (name: string) => string;
    decrease: (name: string) => string;
    increase: (name: string) => string;
    quantityInvalid: string;
    removedTitle: string;
    restore: (name: string) => string;
    noCardsToPrint: string;
  };
  save: {
    saved: string;
    unsaved: string;
    unavailable: string;
    corrupt: string;
    externalChanged: string;
    reload: string;
  };
  export: {
    title: string;
    profile: string;
    profiles: { historique: string; massicot: string };
    summary: (cards: number, faces: number, sheets: number) => string;
    missing: (count: number) => string;
    create: string;
    stop: string;
    running: string;
    progress: (done: number, total: number) => string;
    done: string;
    stopped: string;
    failed: string;
  };
};

export const fr = {
  layout: {
    brand: "Phyrexian Foundry",
    skip: "Aller au contenu",
    navigation: "Outils",
    duplicator: "Duplicator",
    slogans: {
      duplicator: "Préparez, choisissez, imprimez.",
      incubator: "Personnalisez, créez, modifiez.",
      augur: "Analysez, améliorez, anticipez.",
    },
    incubator: "Incubator",
    incubatorSoon: "Incubator arrive bientôt : on pourra y créer ses propres cartes.",
    augur: "Augur",
    augurSoon: "Augur arrivera plus tard.",
    notFound: "Page introuvable",
    backHome: "Revenir à l'accueil",
    useTheme: { light: "Passer en mode clair", dark: "Passer en mode sombre" },
    unofficial:
      "Site de fans non officiel, sans lien avec Wizards of the Coast. Images fournies par Scryfall.",
    switchLanguage: "English",
    languageFailed: "La langue n'a pas pu être chargée. Réessaie.",
    legalNav: "Informations légales",
    legalLoading: "Chargement de la page…",
    legalFailed: "La page n'a pas pu être chargée. Recharge la page.",
    legal: {
      conditions: "Conditions d'utilisation",
      mentions: "Mentions légales",
      confidentialite: "Confidentialité",
      cookies: "Cookies",
      propriete: "Propriété intellectuelle",
      credits: "Crédits",
      contact: "Contact",
    },
  },
  duplicator: {
    listLabel: "Liste de cartes",
    listHint: "Une carte par ligne, en français ou en anglais. Exemple : 4 Sol Ring",
    prepare: "Préparer les visuels",
    results: "Cartes",
    empty: "Les cartes de la liste s'afficheront ici.",
    loading: "Recherche des cartes…",
    ready: (count: number) => plural(count, "carte prête", "cartes prêtes"),
    nothingToPrepare: "Aucune carte à préparer. Ajoute au moins une ligne à la liste.",
    unavailable: "Scryfall ne répond pas. La liste est conservée : réessaie dans un instant.",
    missingTitle: "Cartes introuvables",
    fallbackTitle: "Édition demandée introuvable",
    fallbackNote: "carte trouvée par son nom",
    problemsTitle: "Lignes non comprises",
    line: (line: number, text: string) => `Ligne ${line} : ${text}`,
    reasons: { quantity: "quantité entre 0 et 500", name: "nom absent" },
    quantity: "Quantité :",
    quantityLabel: (name: string) => `Quantité de ${name}`,
    decrease: (name: string) => `Diminuer la quantité de ${name}`,
    increase: (name: string) => `Augmenter la quantité de ${name}`,
    quantityInvalid: "Quantité refusée : choisis un nombre entier entre 0 et 500.",
    removedTitle: "Cartes retirées de l'impression",
    restore: (name: string) => `Réintégrer ${name}`,
    noCardsToPrint:
      "Aucune carte à imprimer : toutes les quantités sont à 0. Réintègre une carte pour créer le PDF.",
  },
  save: {
    saved: "Enregistré sur cet appareil",
    unsaved: "Non enregistré",
    unavailable:
      "L'enregistrement sur cet appareil est indisponible. Le site fonctionne, mais tes changements ne sont pas gardés.",
    corrupt:
      "Les données enregistrées sont illisibles : elles sont conservées, mais le deck ne peut pas être restauré.",
    externalChanged: "Le deck a changé dans un autre onglet.",
    reload: "Recharger le deck enregistré",
  },
  export: {
    title: "Créer le PDF",
    profile: "Réglage de coupe",
    profiles: {
      historique: "Historique (0,508 mm entre les cartes)",
      massicot: "Massicot (cartes collées)",
    },
    summary: (cards: number, faces: number, sheets: number) =>
      [
        plural(cards, "carte", "cartes"),
        plural(faces, "face", "faces"),
        plural(sheets, "feuille A4", "feuilles A4"),
      ].join(" · "),
    missing: (count: number) =>
      count > 1
        ? `${count} cartes introuvables ne seront pas dans le PDF.`
        : "1 carte introuvable ne sera pas dans le PDF.",
    create: "Créer le PDF",
    stop: "Arrêter",
    running: "Création du PDF…",
    progress: (done: number, total: number) => `${plural(done, "image", "images")} sur ${total}`,
    done: "PDF prêt. Imprime-le à 100 %, sans ajustement.",
    stopped: "Création arrêtée.",
    failed: "Le PDF n'a pas pu être créé. La liste est conservée : réessaie dans un instant.",
  },
} as const;
