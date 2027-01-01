import type { LegalTexts } from "./legal.fr.ts";

export const legalEn: LegalTexts = {
  banner: "Draft text, to be completed before launch",
  pages: {
    conditions: {
      title: "Terms of use",
      sections: [
        {
          heading: "What the site does",
          paragraphs: [
            "Phyrexian Foundry helps prepare printable Magic: The Gathering card visuals. There is no account.",
            "No Phyrexian Foundry server processes your lists: preparation happens in your browser.",
          ],
        },
        {
          heading: "Card lookups",
          paragraphs: [
            "Card names and images are requested from Scryfall. Scryfall therefore receives your IP address, like the site's host.",
            "Use the site at your own risk: this draft text does not say that all uses are authorised.",
          ],
        },
        {
          heading: "To be completed",
          paragraphs: ["The detailed terms of use are to be completed before launch."],
        },
      ],
    },
    mentions: {
      title: "Legal notice",
      sections: [
        { heading: "Publisher", paragraphs: ["To be completed."] },
        { heading: "Host", paragraphs: ["To be completed."] },
        { heading: "Contact", paragraphs: ["To be completed."] },
        {
          heading: "Nature of the site",
          paragraphs: [
            "Unofficial fan site, not affiliated with Wizards of the Coast or Scryfall.",
          ],
        },
      ],
    },
    confidentialite: {
      title: "Privacy",
      sections: [
        {
          heading: "No account, no server of our own",
          paragraphs: [
            "There is no account. No Phyrexian Foundry server processes your lists: they stay in your browser.",
            "Data is nevertheless transmitted: card names and images are requested from Scryfall, which therefore receives your IP address, like the site's host.",
            "When you ask for a card to be translated and your browser cannot do it, its text is sent to MyMemory (Translated), which also receives your IP address and may keep that text.",
          ],
        },
        {
          heading: "What stays in the browser",
          paragraphs: [
            "The language and theme are kept in the browser. Your saved decks are also kept there. No advertising tracker is installed.",
            "To erase this data, delete the site's data in your browser's settings: the saved decks, language and theme will then be erased.",
          ],
        },
        {
          heading: "To be completed",
          paragraphs: ["The detailed policy is to be completed before launch."],
        },
      ],
    },
    cookies: {
      title: "Cookies and local storage",
      sections: [
        {
          heading: "Preferences in the browser",
          paragraphs: [
            "The language and theme are kept in the browser, in the browser's local storage. Your saved decks are also kept there.",
            "No advertising tracker is installed and no advertising cookie is set.",
            "To erase this data, delete the site's data in your browser's settings: the saved decks, language and theme will then be erased.",
          ],
        },
        {
          heading: "Card lookups",
          paragraphs: [
            "Card names and images are requested from Scryfall, which therefore receives your IP address, like the site's host.",
          ],
        },
        {
          heading: "To be completed",
          paragraphs: ["The detailed list is to be completed before launch."],
        },
      ],
    },
    propriete: {
      title: "Intellectual property",
      sections: [
        {
          heading: "Fan site",
          paragraphs: [
            "Unofficial site, not affiliated with Wizards of the Coast or Scryfall.",
            "Card names and images belong to their rights holders. This text does not say that all uses are authorised.",
          ],
        },
        {
          heading: "To be completed",
          paragraphs: ["The detailed property rules are to be completed before launch."],
        },
      ],
    },
    credits: {
      title: "Credits",
      sections: [
        {
          heading: "Images",
          paragraphs: [
            "Card images come from Scryfall. When the local helper is running, they also come from Gatherer and the Wizards of the Coast website. None of these sites is a partner of this one.",
          ],
        },
        {
          heading: "Nature of the site",
          paragraphs: [
            "Unofficial fan site, not affiliated with Wizards of the Coast or Scryfall.",
          ],
        },
        {
          heading: "To be completed",
          paragraphs: ["The other credits are to be completed before launch."],
        },
      ],
    },
    contact: {
      title: "Contact",
      sections: [
        { heading: "Coordinates", paragraphs: ["To be completed."] },
        {
          heading: "Publisher and host",
          paragraphs: ["Publisher: to be completed. Host: to be completed."],
        },
      ],
    },
  },
};
