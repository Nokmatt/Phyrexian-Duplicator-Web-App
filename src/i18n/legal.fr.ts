export type LegalPageId =
  "conditions" | "mentions" | "confidentialite" | "cookies" | "propriete" | "credits" | "contact";

export type LegalTexts = {
  banner: string;
  pages: Record<
    LegalPageId,
    { title: string; sections: { heading: string; paragraphs: string[] }[] }
  >;
};

export const legalFr: LegalTexts = {
  banner: "Texte provisoire, à compléter avant la mise en ligne",
  pages: {
    conditions: {
      title: "Conditions d'utilisation",
      sections: [
        {
          heading: "Ce que fait le site",
          paragraphs: [
            "Phyrexian Foundry aide à préparer des visuels de cartes Magic : The Gathering à imprimer. Il n'y a pas de compte.",
            "Aucun serveur de Phyrexian Foundry ne traite vos listes : la préparation se fait dans votre navigateur.",
          ],
        },
        {
          heading: "Recherches de cartes",
          paragraphs: [
            "Les noms de cartes et les images sont demandés à Scryfall. Scryfall reçoit donc votre adresse IP, comme l'hébergeur du site.",
            "Utilisez le site à vos risques : ce texte provisoire ne dit pas que tous les usages sont autorisés.",
          ],
        },
        {
          heading: "À compléter",
          paragraphs: [
            "Les règles détaillées d'utilisation sont à compléter avant la mise en ligne.",
          ],
        },
      ],
    },
    mentions: {
      title: "Mentions légales",
      sections: [
        {
          heading: "Éditeur",
          paragraphs: ["À compléter."],
        },
        {
          heading: "Hébergeur",
          paragraphs: ["À compléter."],
        },
        {
          heading: "Contact",
          paragraphs: ["À compléter."],
        },
        {
          heading: "Nature du site",
          paragraphs: [
            "Site de fans non officiel, sans lien avec Wizards of the Coast ni Scryfall.",
          ],
        },
      ],
    },
    confidentialite: {
      title: "Confidentialité",
      sections: [
        {
          heading: "Pas de compte, pas de serveur propre",
          paragraphs: [
            "Il n'y a pas de compte. Aucun serveur de Phyrexian Foundry ne traite vos listes : elles restent dans votre navigateur.",
            "Des données sont néanmoins transmises : les noms de cartes et les images sont demandés à Scryfall, qui reçoit donc votre adresse IP, comme l'hébergeur du site.",
            "Quand vous demandez la traduction d'une carte et que votre navigateur ne sait pas la faire, son texte est envoyé à MyMemory (Translated), qui reçoit aussi votre adresse IP et peut conserver ce texte.",
          ],
        },
        {
          heading: "Ce qui reste dans le navigateur",
          paragraphs: [
            "La langue et le thème sont gardés dans le navigateur. Vos decks enregistrés y sont aussi gardés. Aucun traceur publicitaire n'est installé.",
            "Pour effacer ces données, supprimez les données du site dans les réglages de votre navigateur : les decks, la langue et le thème enregistrés seront alors effacés.",
          ],
        },
        {
          heading: "À compléter",
          paragraphs: ["La politique détaillée est à compléter avant la mise en ligne."],
        },
      ],
    },
    cookies: {
      title: "Cookies et stockage local",
      sections: [
        {
          heading: "Préférences dans le navigateur",
          paragraphs: [
            "La langue et le thème sont gardés dans le navigateur, dans le stockage local du navigateur. Vos decks enregistrés y sont aussi gardés.",
            "Aucun traceur publicitaire n'est installé et aucun cookie publicitaire n'est déposé.",
            "Pour effacer ces données, supprimez les données du site dans les réglages de votre navigateur : les decks, la langue et le thème enregistrés seront alors effacés.",
          ],
        },
        {
          heading: "Recherches de cartes",
          paragraphs: [
            "Les noms de cartes et les images sont demandés à Scryfall, qui reçoit donc votre adresse IP, comme l'hébergeur du site.",
          ],
        },
        {
          heading: "À compléter",
          paragraphs: ["La liste détaillée est à compléter avant la mise en ligne."],
        },
      ],
    },
    propriete: {
      title: "Propriété intellectuelle",
      sections: [
        {
          heading: "Site de fans",
          paragraphs: [
            "Site non officiel, sans lien avec Wizards of the Coast ni Scryfall.",
            "Les noms de cartes et les images appartiennent à leurs ayants droit. Ce texte ne dit pas que tous les usages sont autorisés.",
          ],
        },
        {
          heading: "À compléter",
          paragraphs: [
            "Les règles détaillées de propriété sont à compléter avant la mise en ligne.",
          ],
        },
      ],
    },
    credits: {
      title: "Crédits",
      sections: [
        {
          heading: "Images",
          paragraphs: [
            "Les images de cartes viennent de Scryfall. Quand l'aide locale est lancée, elles viennent aussi de Gatherer et du site de Wizards of the Coast. Aucun de ces sites n'est partenaire de celui-ci.",
          ],
        },
        {
          heading: "Nature du site",
          paragraphs: [
            "Site de fans non officiel, sans lien avec Wizards of the Coast ni Scryfall.",
          ],
        },
        {
          heading: "À compléter",
          paragraphs: ["Les autres crédits sont à compléter avant la mise en ligne."],
        },
      ],
    },
    contact: {
      title: "Contact",
      sections: [
        {
          heading: "Coordonnées",
          paragraphs: ["À compléter."],
        },
        {
          heading: "Éditeur et hébergeur",
          paragraphs: ["Éditeur : à compléter. Hébergeur : à compléter."],
        },
      ],
    },
  },
};
