import type { Texts } from "./fr.ts";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const en: Texts = {
  layout: {
    brand: "Phyrexian Foundry",
    skip: "Skip to content",
    navigation: "Tools",
    duplicator: "Duplicator",
    slogans: {
      duplicator: "Prepare, select & print.",
      incubator: "Create, customize & transform.",
      augur: "Analyze, improve & anticipate.",
    },
    incubator: "Incubator",
    incubatorSoon: "Incubator is coming soon: you will be able to create your own cards.",
    augur: "Augur",
    augurSoon: "Augur will come later.",
    notFound: "Page not found",
    backHome: "Back to home",
    useTheme: { light: "Switch to light mode", dark: "Switch to dark mode" },
    unofficial:
      "Unofficial fan site, not affiliated with Wizards of the Coast. Images provided by Scryfall.",
    switchLanguage: "Français",
    languageFailed: "The language could not be loaded. Try again.",
    legalNav: "Legal information",
    legalLoading: "Loading the page…",
    legalFailed: "The page could not be loaded. Reload the page.",
    legal: {
      conditions: "Terms of use",
      mentions: "Legal notice",
      confidentialite: "Privacy",
      cookies: "Cookies",
      propriete: "Intellectual property",
      credits: "Credits",
      contact: "Contact",
    },
  },
  duplicator: {
    listLabel: "Card list",
    listHint: "One card per line, in French or English. Example: 4 Sol Ring",
    prepare: "Prepare the visuals",
    results: "Cards",
    empty: "The cards from the list will appear here.",
    loading: "Searching for cards…",
    ready: (count: number) => plural(count, "card ready", "cards ready"),
    nothingToPrepare: "No card to prepare. Add at least one line to the list.",
    unavailable: "Scryfall is not responding. The list is kept: try again in a moment.",
    missingTitle: "Cards not found",
    fallbackTitle: "Requested edition not found",
    fallbackNote: "found by name",
    problemsTitle: "Lines not understood",
    line: (line: number, text: string) => `Line ${line}: ${text}`,
    reasons: { quantity: "quantity between 0 and 500", name: "missing name" },
    quantity: "Quantity:",
    quantityLabel: (name: string) => `Quantity for ${name}`,
    decrease: (name: string) => `Decrease the quantity for ${name}`,
    increase: (name: string) => `Increase the quantity for ${name}`,
    quantityInvalid: "Quantity rejected: choose a whole number between 0 and 500.",
    removedTitle: "Cards removed from printing",
    restore: (name: string) => `Restore ${name}`,
    noCardsToPrint: "No card to print: all quantities are 0. Restore a card to create the PDF.",
  },
  save: {
    saved: "Saved on this device",
    unsaved: "Not saved",
    unavailable:
      "Saving on this device is unavailable. The site still works, but your changes are not kept.",
    corrupt: "The saved data is unreadable: it is kept, but the deck cannot be restored.",
    externalChanged: "The deck changed in another tab.",
    reload: "Reload the saved deck",
  },
  export: {
    title: "Create the PDF",
    profile: "Cutting setting",
    profiles: {
      historique: "Classic (0.508 mm between cards)",
      massicot: "Guillotine (cards touching)",
    },
    summary: (cards: number, faces: number, sheets: number) =>
      [
        plural(cards, "card", "cards"),
        plural(faces, "face", "faces"),
        plural(sheets, "A4 sheet", "A4 sheets"),
      ].join(" · "),
    missing: (count: number) =>
      count > 1
        ? `${count} cards not found will not be in the PDF.`
        : "1 card not found will not be in the PDF.",
    create: "Create the PDF",
    stop: "Stop",
    running: "Creating the PDF…",
    progress: (done: number, total: number) => `${plural(done, "image", "images")} of ${total}`,
    done: "PDF ready. Print it at 100%, without adjustment.",
    stopped: "Creation stopped.",
    failed: "The PDF could not be created. The list is kept: try again in a moment.",
  },
};
