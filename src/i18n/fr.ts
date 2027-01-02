import { manaFr } from "./mana.fr.ts";
import { readMana } from "./mana.ts";

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** Forme des textes affichés : chaque langue fournit ces clés, avec des chaînes libres. */
export type LibraryError =
  | "absent"
  | "blocked"
  | "corrupt"
  | "exportTooLarge"
  | "invalid"
  | "invalidName"
  | "libraryFull"
  | "quota"
  | "tooLarge"
  | "tooManyDecks"
  | "truncated"
  | "unavailable"
  | "unknownVersion"
  | "vaultInvalid"
  | "vaultTooLarge"
  | "desktopTooLarge";
export type Texts = {
  layout: {
    brand: string;
    skip: string;
    navigation: string;
    duplicator: string;
    library: string;
    slogans: { duplicator: string; incubator: string; augur: string };
    incubator: string;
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
    errorTitle: string;
    errorMessage: string;
    retry: string;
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
    hideList: string;
    enlarge: (name: string) => string;
    /** À la place de l'édition, sous une carte faite par la personne. */
    creation: string;
    close: string;
    commander: (names: string) => string;
    listChanged: string;
    listHint: string;
    openFile: string;
    openFileHint: string;
    restorePrevious: string;
    fileLoaded: string;
    link: {
      field: string;
      hint: string;
      read: string;
      readLong: string;
      unknown: string;
      preview: string;
      label: string;
      reading: (site: string) => string;
      waking: (site: string) => string;
      moxfield: string;
      openMoxfield: string;
      paste: string;
      copied: string;
      copiedCount: (count: number) => string;
      pasteProblems: Record<"denied" | "notDeck", string>;
      errors: Record<
        "helper" | "missing" | "refused" | "down" | "malformed",
        (site: string) => string
      >;
    };
    fileErrors: Record<"empty" | "tooLarge" | "notText" | "unreadable", string>;
    prepare: string;
    reset: string;
    resetHint: string;
    resetPrompt: string;
    results: string;
    empty: string;
    loading: string;
    searchSteps: {
      lookup: string;
      french: string;
      name: string;
      flavor: string;
      edition: string;
      token: string;
      position: (from: number, to: number, total: number) => string;
      page: (number: number, total: number) => string;
      pause: (seconds: number) => string;
    };
    editions: {
      title: string;
      label: string;
      incomplete: (count: number, source: string) => string;
      noAide: string;
    };
    ready: (count: number) => string;
    nothingToPrepare: string;
    unavailable: string;
    missingTitle: string;
    createMissing: string;
    createMissingNamed: (name: string) => string;
    fallbackTitle: string;
    fallbackNote: string;
    problemsTitle: string;
    line: (line: number, text: string) => string;
    reasons: { quantity: string; name: string; limitText: string; limitLine: string };
    misread: { link: string; several: string };
    quantityLabel: (name: string) => string;
    decrease: (name: string) => string;
    increase: (name: string) => string;
    quantityInvalid: string;
    remove: (name: string) => string;
    removeLabel: string;
    removeConfirm: (name: string) => string;
    notPrinted: string;
    sections: Record<
      "commander" | "main" | "companion" | "sideboard" | "maybeboard" | "tokens",
      string
    >;
    printAlso: (section: string) => string;
    visuals: (count: number) => string;
    madeBy: (names: string[]) => string;
    blurry: {
      mark: string;
      hint: string;
      count: (count: number) => string;
      show: string;
      showAll: string;
    };
    arrange: {
      search: string;
      placeholder: string;
      order: string;
      orders: Record<"list" | "name" | "type" | "mana", string>;
      view: string;
      views: Record<"large" | "normal" | "small" | "rows", string>;
      none: string;
      clear: string;
    };
    readingInfo: string;
    tokens: {
      add: string;
      hint: string;
      reading: string;
      added: (count: number) => string;
      failed: string;
    };
    typeFilters: {
      clear: string;
      visible: (count: number) => string;
      groups: Record<
        | "creatures"
        | "planeswalkers"
        | "battles"
        | "instants"
        | "sorceries"
        | "artifacts"
        | "enchantments"
        | "lands"
        | "kindred"
        | "planes"
        | "phenomena"
        | "schemes"
        | "conspiracies"
        | "dungeons"
        | "vanguards"
        | "tokens"
        | "other",
        string
      >;
    };
    noCardsToPrint: string;
    noGroupToPrint: string;
    deckSet: {
      title: string;
      choose: string;
      random: string;
      randomHint: string;
      count: (code: string, cards: number) => string;
      reading: (left: number) => string;
      none: string;
      summary: (changed: number, unchanged: number) => string;
      kept: (cards: number) => string;
      replaced: (cards: number) => string;
      keep: string;
      apply: string;
      undo: string;
    };
    quality: {
      dpi: (value: number) => string;
      pending: string;
      unknown: string;
      low: string;
      size: (width: number, height: number) => string;
    };
    gallery: {
      enlarge: string;
      shrink: string;
      split: string;
      undo: string;
      faces: {
        legend: string;
        one: (face: number) => string;
        both: string;
        print: (face: number) => string;
        printShort: string;
        atLeastOne: string;
        only: (face: number) => string;
        hint: string;
      };
      lowRes: string;
      lowResHint: string;
      loading: string;
      partial: (count: number) => string;
      complete: (count: number) => string;
      noOther: string;
      error: string;
      gathererError: string;
      gathererAbsent: string;
      applyNext: string;
      previous: string;
      remake: string;
      remakeHint: string;
      copies: {
        legend: string;
        all: string;
        allShort: string;
        one: (number: number) => string;
        applyAll: string;
        blurry: (count: number) => string;
        onlyBlurry: string;
        showAll: string;
      };
      random: { one: string; hint: string; all: string; allHint: string };
      filtered: (shown: number, total: number, searching: boolean) => string;
      filters: {
        title: (active: number) => string;
        source: string;
        lang: string;
        all: string;
        fullArt: string;
        foil: string;
        highRes: string;
        set: string;
        setSearch: string;
        setClear: string;
        setNone: string;
        setDetail: (code: string, numbers: string) => string;
        none: string;
        clear: string;
        searchScryfall: string;
      };
      retry: string;
      thumbnails: string;
      edition: (setName: string, set: string, number: string, language: string) => string;
      langNames: { fr: string; en: string };
    };
  };
  save: {
    saved: string;
    unsaved: string;
    unavailable: string;
    blocked: string;
    corrupt: string;
    externalChanged: string;
    reload: string;
  };
  commander: {
    label: string;
    choose: string;
    none: string;
    partner: string;
    addPartner: string;
    search: string;
    notFound: string;
    canLead: string;
    saved: string;
  };
  library: {
    title: string;
    slogan: string;
    saveCurrent: string;
    nameLabel: string;
    save: string;
    saved: string;
    duplicatePrompt: (name: string) => string;
    confirm: string;
    cancel: string;
    nothingToSave: string;
    copyWord: string;
    openPrompt: string;
    empty: string;
    loading: string;
    errors: Record<LibraryError, string>;
    corrupt: string;
    corruptSaved: string;
    open: string;
    rename: string;
    renameLabel: (name: string) => string;
    duplicate: string;
    delete: string;
    deletePrompt: (name: string) => string;
    export: string;
    import: string;
    vault: {
      exportAll: string;
      saving: string;
      restoring: string;
      saved: (decks: number, cards: number) => string;
      missing: (count: number) => string;
      unsaved: string;
      added: (decks: number, cards: number) => string;
      present: (decks: number, cards: number) => string;
      partial: string;
    };
    desktop: { lost: (count: number) => string; back: string };
    renamed: string;
    duplicated: (name: string) => string;
    deleted: string;
    imported: (name: string) => string;
    unknownDate: string;
    shelf: string;
    deckCount: (count: number) => string;
    foundCount: (found: number, total: number) => string;
    search: string;
    searchPlaceholder: string;
    order: string;
    orders: { date: string; name: string };
    noneFound: string;
    clearSearch: string;
    count: (cards: number, faces: number) => string;
    moreActions: (name: string) => string;
    emptyHint: string;
  };
  mana: { cost: (codes: string[]) => string; unknown: string };
  /** Panneau « Personnalisé » : réglages, aperçu et erreurs. */
  print: {
    spacing: string;
    marks: string;
    markStyles: Record<"long" | "short" | "none", string>;
    position: string;
    options: string;
    fields: Record<
      | "gapMm"
      | "thicknessMm"
      | "fromCardMm"
      | "fromPageMm"
      | "offsetXMm"
      | "offsetYMm"
      | "backOffsetXMm"
      | "backOffsetYMm",
      string
    >;
    duplex: string;
    duplexHint: string;
    ruler: string;
    rulerShort: string;
    light: string;
    lightHint: string;
    back: Record<"choose" | "change" | "classic" | "current" | "failed", string>;
    resetMassicot: string;
    resetDesktop: string;
    fixed: string;
    preview: string;
    enlarge: string;
    enlargeFailed: string;
    close: string;
    page: (index: number, total: number) => string;
    previous: string;
    next: string;
    range: (label: string, min: string, max: string) => string;
    problems: Record<"page" | "marks" | "overlap", string>;
  };
  export: {
    title: string;
    profile: string;
    profiles: { massicot: string; custom: string };
    profileNames: { massicot: string; custom: string };
    showOptions: string;
    hideOptions: string;
    deck: (cards: number, multiples: number, tokens: number) => string;
    summary: (cards: number, faces: number, sheets: number) => string;
    missing: (count: number) => string;
    create: string;
    stop: string;
    running: string;
    progress: (done: number, total: number) => string;
    assembling: string;
    done: string;
    open: string;
    tabBlocked: string;
    stopped: string;
    changed: string;
    failed: string;
    failedCard: (name: string) => string;
    failedHelper: string;
  };
};

export const fr = {
  layout: {
    brand: "Phyrexian Foundry",
    skip: "Aller au contenu",
    navigation: "Outils",
    duplicator: "Duplicator",
    library: "Vault",
    slogans: {
      duplicator: "Préparez, choisissez, imprimez.",
      incubator: "Personnalisez, créez, modifiez.",
      augur: "Analysez, améliorez, anticipez.",
    },
    incubator: "Incubator",
    augur: "Augur",
    augurSoon: "Augur arrivera plus tard.",
    notFound: "Page introuvable",
    backHome: "Revenir à l'accueil",
    useTheme: { light: "Passer en mode clair", dark: "Passer en mode sombre" },
    unofficial:
      "Site de fans non officiel, sans lien avec Wizards of the Coast. Images issues de Scryfall, de Gatherer et du site de Wizards.",
    switchLanguage: "English",
    languageFailed: "La langue n'a pas pu être chargée. Réessaie.",
    legalNav: "Informations légales",
    legalLoading: "Chargement de la page…",
    legalFailed: "La page n'a pas pu être chargée. Recharge la page.",
    errorTitle: "La page n'a pas pu être chargée",
    errorMessage: "Vérifie ta connexion, puis réessaie.",
    retry: "Réessayer",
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
    hideList: "Replier la liste",
    enlarge: (name: string) => `Agrandir ${name}`,
    creation: "Carte à toi",
    close: "Fermer",
    commander: (names: string) => `Commandant : ${names}`,
    listChanged: "Liste modifiée : prépare de nouveau les visuels.",
    listHint: "Une carte par ligne, en français ou en anglais. Exemple : 4 Sol Ring",
    openFile: "Ouvrir un fichier",
    openFileHint: "Dépose un fichier .txt, .dec, .csv ou .mtga sur le champ, ou choisis-le.",
    restorePrevious: "Reprendre l'ancienne liste",
    fileLoaded: "Fichier chargé dans la liste.",
    link: {
      field: "Lien d'un deck",
      hint: "Moxfield, Archidekt ou EDHREC (deck moyen d'un commandant).",
      read: "Lire",
      readLong: "Lire le lien",
      unknown: "Ce lien n'est pas celui d'un deck Moxfield, Archidekt ou EDHREC.",
      preview:
        "EDHREC ne laisse pas lire ce deck précis. Ouvre-le, suis le lien vers son site d'origine et colle ce lien ici, ou colle la liste plus bas.",
      label: "Lecture du deck…",
      reading: (site: string) => `${site} · lecture du deck`,
      waking: (site: string) => `${site} · lecture du deck, jusqu'à une minute au premier lien`,
      moxfield:
        "Moxfield ne laisse pas encore ce site lire ses decks. Dans son onglet, ouvre « More », puis « Export », et copie la liste : à ton retour, elle se pose ici toute seule.",
      openMoxfield: "Ouvrir le deck sur Moxfield",
      paste: "Coller la liste",
      copied: "Deck list copiée",
      copiedCount: (count: number) => (count > 1 ? `${count} cartes` : `${count} carte`),
      pasteProblems: {
        denied: "Ton navigateur attend un clic : appuie sur « Coller la liste ».",
        notDeck: "Pas de nouvelle liste à coller. Copie-la sur Moxfield, puis reviens ici.",
      },
      errors: {
        helper: (site: string) =>
          `Le serveur qui lit les liens ${site} n'est pas joignable. Copie la liste depuis le site et colle-la ici.`,
        missing: (site: string) =>
          `${site} ne trouve pas ce deck : il est privé, vide ou supprimé.`,
        refused: (site: string) =>
          `${site} refuse la lecture de ce deck. Copie la liste depuis le site et colle-la ici.`,
        down: (site: string) =>
          `${site} ne répond pas. Le lien est conservé : réessaie dans un instant.`,
        malformed: (site: string) =>
          `La réponse de ${site} est illisible. Copie la liste depuis le site et colle-la ici.`,
      },
    },
    fileErrors: {
      empty: "Le fichier est vide : la liste n'a pas changé.",
      tooLarge: "Le fichier dépasse 1 000 000 de caractères : la liste n'a pas changé.",
      notText: "Ce fichier n'est pas un texte de liste : la liste n'a pas changé.",
      unreadable: "Le fichier n'a pas pu être lu : la liste n'a pas changé.",
    },
    prepare: "Préparer les visuels",
    reset: "Reset",
    resetHint: "Vider le Duplicator",
    resetPrompt:
      "Vider tout le Duplicator ? La liste, les visuels choisis et les réglages d'impression seront effacés. « Vault » ne change pas.",
    results: "Cartes",
    empty: "Les cartes de la liste s'afficheront ici.",
    loading: "Recherche des cartes…",
    searchSteps: {
      lookup: "Recherche chez Scryfall",
      french: "Versions françaises",
      name: "Recherche par nom",
      flavor: "Noms alternatifs",
      edition: "Éditions demandées, en français",
      token: "Jetons",
      position: (from: number, to: number, total: number) =>
        from === to ? `carte ${from} sur ${total}` : `cartes ${from} à ${to} sur ${total}`,
      page: (number: number, total: number) => `page ${number} sur ${total}`,
      pause: (seconds: number) =>
        `Scryfall demande une pause de ${seconds} s, la recherche reprend ensuite`,
    },
    editions: {
      title: "Éditions",
      label: "Recherche de toutes les éditions…",
      incomplete: (count: number, source: string) =>
        `${plural(count, "carte incomplète", "cartes incomplètes")} chez ${source}.`,
      noAide: "Gatherer n'est pas disponible ici : seules les éditions de Scryfall sont proposées.",
    },
    ready: (count: number) => plural(count, "carte prête", "cartes prêtes"),
    nothingToPrepare: "Aucune carte à préparer. Ajoute au moins une ligne à la liste.",
    unavailable: "Scryfall ne répond pas. La liste est conservée : réessaie dans un instant.",
    missingTitle: "Cartes introuvables",
    createMissing: "Créer dans Incubator",
    createMissingNamed: (name: string) => `Créer dans Incubator : ${name}`,
    fallbackTitle: "Édition demandée introuvable",
    fallbackNote: "carte trouvée par son nom",
    problemsTitle: "Lignes non comprises",
    line: (line: number, text: string) => `Ligne ${line} : ${text}`,
    reasons: {
      quantity: "quantité entre 0 et 500",
      name: "nom absent",
      limitText: "texte de plus de 1 000 000 caractères",
      limitLine: "ligne de plus de 500 caractères",
    },
    misread: {
      link: "colle ce lien dans le champ « Lien d'un deck »",
      several: "écris une seule carte par ligne",
    },
    quantityLabel: (name: string) => `Quantité de ${name}`,
    decrease: (name: string) => `Diminuer la quantité de ${name}`,
    increase: (name: string) => `Augmenter la quantité de ${name}`,
    quantityInvalid: "Quantité refusée : entre 0 et 500.",
    remove: (name: string) => `Supprimer ${name}`,
    removeLabel: "Supprimer",
    removeConfirm: (name: string) => `Supprimer ${name} de la préparation ?`,
    notPrinted: "Non imprimée",
    sections: {
      commander: "Commandant",
      main: "Deck principal",
      companion: "Compagnon",
      sideboard: "Réserve",
      maybeboard: "Maybeboard",
      tokens: "Jetons",
    },
    visuals: (count: number) => `${count} visuels`,
    madeBy: ([first = "", ...others]: string[]) =>
      `Créé par ${first}${others.length > 1 ? ` et ${others.length} autres` : others.length === 1 ? ` et ${others[0]}` : ""}`,
    blurry: {
      mark: "Flou",
      hint: "Image floue : clique sur la carte pour choisir un autre visuel.",
      count: (count: number) =>
        count > 1 ? `${count} cartes ont une image floue.` : "1 carte a une image floue.",
      show: "Les voir",
      showAll: "Voir toutes les cartes",
    },
    printAlso: (section: string) => `Imprimer aussi : ${section}`,
    arrange: {
      search: "Chercher une carte",
      placeholder: "Chercher",
      order: "Ordre des cartes",
      orders: { list: "Liste", name: "Nom", type: "Type", mana: "Coût" },
      view: "Affichage",
      views: { large: "Grandes images", normal: "Images", small: "Petites images", rows: "Lignes" },
      none: "Aucune carte ne correspond.",
      clear: "Effacer",
    },
    tokens: {
      add: "Ajouter les jetons",
      hint: "Trouve les jetons que créent les cartes du deck",
      reading: "Recherche des jetons du deck",
      added: (count: number) =>
        count === 0
          ? "Aucun jeton à ajouter."
          : count === 1
            ? "1 jeton ajouté à la liste."
            : `${count} jetons ajoutés à la liste.`,
      failed:
        "La recherche des jetons a échoué. La liste n'a pas changé. Réessaie dans un instant.",
    },
    readingInfo: "Lecture des informations des cartes : types et images floues",
    typeFilters: {
      clear: "Retirer les filtres de type",
      visible: (count: number) => `${count} ${count > 1 ? "cartes visibles" : "carte visible"}`,
      groups: {
        creatures: "Créatures",
        planeswalkers: "Planeswalkers",
        battles: "Batailles",
        instants: "Éphémères",
        sorceries: "Rituels",
        artifacts: "Artefacts",
        enchantments: "Enchantements",
        lands: "Terrains",
        kindred: "Parenté",
        planes: "Plans",
        phenomena: "Phénomènes",
        schemes: "Machinations",
        conspiracies: "Conspirations",
        dungeons: "Donjons",
        vanguards: "Avant-garde",
        tokens: "Tokens",
        other: "Autres cartes",
      },
    },
    noGroupToPrint:
      "Aucune carte à imprimer : coche « Imprimer aussi » pour un groupe afin de créer le PDF.",
    deckSet: {
      title: "Visuels de tout le deck",
      choose: "Choisir une extension",
      random: "Tout au hasard",
      randomHint: "Un visuel au hasard pour chaque exemplaire, en français et net quand il existe",
      count: (code: string, cards: number) =>
        `${code} · ${plural(cards, "carte", "cartes")} du deck`,
      reading: (left: number) =>
        `Recherche des éditions : encore ${plural(left, "carte", "cartes")}. La liste et les nombres vont changer.`,
      none: "Aucune carte du deck n'a d'édition connue pour l'instant.",
      summary: (changed: number, unchanged: number) =>
        `${plural(changed, "carte change", "cartes changent")} de visuel, ${plural(unchanged, "carte reste comme elle est", "cartes restent comme elles sont")}.`,
      kept: (cards: number) =>
        `${plural(cards, "visuel choisi à la main ou écrit dans la liste est gardé", "visuels choisis à la main ou écrits dans la liste sont gardés")}.`,
      replaced: (cards: number) =>
        `${plural(cards, "visuel choisi à la main ou écrit dans la liste sera remplacé", "visuels choisis à la main ou écrits dans la liste seront remplacés")}.`,
      keep: "Garder mes choix",
      apply: "Appliquer",
      undo: "Revenir aux visuels d'avant",
    },
    noCardsToPrint:
      "Aucune carte à imprimer : toutes les quantités sont à 0. Réintègre une carte pour créer le PDF.",
    quality: {
      dpi: (value: number) => `${value} DPI`,
      pending: "DPI …",
      unknown: "DPI ?",
      low: "Moins de 200 DPI : l'image risque d'être floue à l'impression.",
      size: (width: number, height: number) => `${width} × ${height} px`,
    },
    gallery: {
      enlarge: "Agrandir la fenêtre",
      shrink: "Réduire la fenêtre",
      split: "Largeur de la grande carte",
      undo: "Revenir au visuel d'avant",
      faces: {
        legend: "Face affichée",
        one: (face: number) => `Face ${face}`,
        both: "Les deux",
        print: (face: number) => `Imprimer la face ${face}`,
        printShort: "Imprimer",
        atLeastOne: "Une face au moins s'imprime.",
        only: (face: number) => `Face ${face} seule`,
        hint: "Un visuel choisi ici ne change que cette face.",
      },
      lowRes: "Image floue",
      lowResHint: "le scan fourni par Scryfall manque de netteté, même si sa taille est bonne.",
      loading: "Recherche des éditions…",
      partial: (count: number) => `${count} visuels, recherche en cours`,
      complete: (count: number) => `${count} visuels`,
      noOther: "Aucune autre édition trouvée.",
      error: "La recherche des éditions a échoué. Les visuels déjà reçus restent utilisables.",
      gathererError: "Gatherer ne répond pas.",
      gathererAbsent:
        "Gatherer n'a pas cette carte : seuls les visuels des autres sources sont proposés.",
      applyNext: "Appliquer et suivante",
      previous: "Carte précédente",
      remake: "Refaire",
      remakeHint: "Refaire cette carte dans Incubator, avec ton illustration et ton texte",
      copies: {
        legend: "Appliquer à",
        all: "Tous les exemplaires",
        allShort: "Tous",
        one: (number: number) => `Exemplaire ${number}`,
        applyAll: "Appliquer à tous",
        blurry: (count: number) => `Flous ${count}`,
        onlyBlurry: "Voir seulement les exemplaires flous",
        showAll: "Voir tous les exemplaires",
      },
      random: {
        one: "Au hasard",
        hint: "Un visuel au hasard parmi ceux qui sont affichés",
        all: "Tous au hasard",
        allHint: "Un visuel au hasard pour chaque exemplaire, parmi ceux qui sont affichés",
      },
      filtered: (shown: number, total: number, searching: boolean) =>
        `${shown} ${shown > 1 ? "visuels" : "visuel"} sur ${total}${searching ? ", recherche en cours" : ""}`,
      filters: {
        title: (active: number) => (active > 0 ? `Filtres (${active})` : "Filtres"),
        source: "Source",
        lang: "Langue",
        all: "Toutes",
        fullArt: "Pleine illustration",
        foil: "Foil",
        highRes: "Image nette",
        set: "Extension",
        setSearch: "Nom, code ou numéro",
        setClear: "Retirer le filtre d'extension",
        setNone: "Aucune extension ne correspond.",
        setDetail: (code: string, numbers: string) => `${code} · n° ${numbers}`,
        none: "Aucun visuel ne correspond aux filtres.",
        clear: "Effacer les filtres",
        searchScryfall: "Chercher sur Scryfall",
      },
      retry: "Réessayer",
      thumbnails: "Éditions",
      edition: (setName: string, set: string, number: string, language: string) =>
        `${setName ? `${setName}, ` : ""}${set.toUpperCase()} ${number}, ${language}`,
      langNames: { fr: "français", en: "anglais" },
    },
  },
  save: {
    saved: "Enregistré sur cet appareil",
    unsaved: "Non enregistré",
    unavailable:
      "L'enregistrement sur cet appareil est indisponible. Le site fonctionne, mais tes changements ne sont pas gardés.",
    blocked: "Ferme les autres onglets de Phyrexian Foundry, puis recharge.",
    corrupt:
      "Les données enregistrées sont illisibles : elles sont conservées, mais le deck ne peut pas être restauré.",
    externalChanged: "Le deck a changé dans un autre onglet.",
    reload: "Recharger le deck enregistré",
  },
  commander: {
    label: "Commandant",
    choose: "Choisir dans la liste",
    none: "Aucun",
    partner: "Partenaire",
    addPartner: "Ajouter un second commandant",
    search: "Chercher une carte du deck",
    notFound: "Aucune carte du deck ne correspond.",
    canLead: "Créature légendaire",
    saved: "Commandant enregistré.",
  },
  library: {
    title: "Vault",
    slogan: "Tes decks enregistrés sur cet appareil.",
    saveCurrent: "Enregistrer le deck",
    nameLabel: "Nom du deck",
    save: "Enregistrer",
    saved: "Deck enregistré.",
    duplicatePrompt: (name: string) => `Un deck nommé « ${name} » existe déjà. Le remplacer ?`,
    confirm: "Confirmer",
    cancel: "Annuler",
    nothingToSave: "Aucun deck en cours : prépare d'abord une liste dans Duplicator.",
    copyWord: "copie",
    openPrompt: "Le deck en cours a des changements qui ne sont pas dans « Vault ». Le remplacer ?",
    empty: "Aucun deck enregistré pour l'instant.",
    loading: "Chargement de tes decks…",
    errors: {
      absent: "Ce deck n'existe plus. Recharge la page.",
      blocked: "Ferme les autres onglets de Phyrexian Foundry, puis recharge.",
      corrupt: "Ce deck est illisible. Rien n'a été changé.",
      exportTooLarge: "Ce deck est trop gros pour être exporté.",
      invalid: "Fichier refusé : ce n'est pas un deck valide. Rien n'a été importé.",
      invalidName: "Choisis un nom de 1 à 80 caractères.",
      libraryFull: "La limite de 200 decks est atteinte. Supprime un deck, puis réessaie.",
      quota: "Il n'y a plus de place sur cet appareil. Rien n'a été enregistré.",
      tooLarge: "Fichier trop gros : 1 000 000 caractères au maximum.",
      tooManyDecks:
        "Vault aurait plus de 200 decks. Supprimes-en, puis réessaie. Rien n'a été importé.",
      truncated: "Fichier incomplet : il manque des decks ou des cartes. Rien n'a été importé.",
      unavailable: "Les decks enregistrés sont indisponibles. Rien n'a été changé.",
      unknownVersion: "Version de fichier inconnue. Rien n'a été importé.",
      vaultInvalid: "Sauvegarde refusée : le fichier est abîmé. Rien n'a été importé.",
      desktopTooLarge: "Ce deck de l'application de bureau dépasse 250 Mo. Rien n'a été importé.",
      vaultTooLarge: "La sauvegarde dépasse 2 Go : rien n'a été enregistré ni importé.",
    },
    corrupt: "Deck illisible",
    corruptSaved: "Enregistré, mais illisible : il est conservé et ne bloque pas les autres.",
    open: "Ouvrir",
    rename: "Renommer",
    renameLabel: (name: string) => `Nouveau nom pour « ${name} »`,
    duplicate: "Dupliquer",
    delete: "Supprimer",
    deletePrompt: (name: string) => `Supprimer « ${name} » ? Cette action est définitive.`,
    export: "Exporter",
    import: "Importer",
    vault: {
      exportAll: "Tout exporter",
      saving: "Sauvegarde de Vault",
      restoring: "Lecture du fichier",
      saved: (decks: number, cards: number) =>
        `Sauvegarde créée : ${plural(decks, "deck", "decks")} et ${plural(cards, "carte", "cartes")}.`,
      missing: (count: number) =>
        `${plural(count, "élément illisible ou trop gros n'y est pas", "éléments illisibles ou trop gros n'y sont pas")}.`,
      unsaved: "Le deck en cours n'y est pas : enregistre-le d'abord dans Vault.",
      added: (decks: number, cards: number) =>
        `Ajouté : ${plural(decks, "deck", "decks")} et ${plural(cards, "carte", "cartes")}.`,
      present: (decks: number, cards: number) =>
        `Déjà là : ${plural(decks, "deck", "decks")} et ${plural(cards, "carte", "cartes")}.`,
      partial:
        "L'import s'est arrêté avant la fin, sans doute par manque de place. Libères-en, puis importe à nouveau ce fichier : rien ne sera doublé.",
    },
    desktop: {
      lost: (count: number) =>
        count > 1
          ? `${count} cartes avaient une image à toi, restée sur ton PC : ajoute-les avec Incubator.`
          : "1 carte avait une image à toi, restée sur ton PC : ajoute-la avec Incubator.",
      back: "Ton dos personnalisé n'y est pas : choisis-le dans les réglages d'impression.",
    },
    renamed: "Deck renommé.",
    duplicated: (name: string) => `Copie créée : ${name}.`,
    deleted: "Deck supprimé.",
    imported: (name: string) => `Deck importé : ${name}.`,
    unknownDate: "Date inconnue",
    shelf: "Bibliothèque",
    deckCount: (count: number) => plural(count, "deck", "decks"),
    foundCount: (found: number, total: number) => `${found} sur ${plural(total, "deck", "decks")}`,
    search: "Chercher un deck par son nom",
    searchPlaceholder: "Chercher",
    order: "Trier les decks",
    orders: { date: "Plus récents", name: "Nom" },
    noneFound: "Aucun deck ne porte ce nom.",
    clearSearch: "Effacer la recherche",
    count: (cards: number, faces: number) =>
      `${plural(cards, "carte", "cartes")} · ${plural(faces, "face", "faces")}`,
    moreActions: (name: string) => `Autres actions pour ${name}`,
    emptyHint: "Prépare une liste dans Duplicator, puis enregistre-la ici.",
  },
  mana: {
    cost: (codes: string[]) => `Coût : ${readMana(codes, manaFr)}`,
    unknown: "Coût inconnu : prépare de nouveau la liste",
  },
  print: {
    spacing: "Espace entre les cartes",
    marks: "Traits de coupe",
    markStyles: { long: "Longs, pour le massicot", short: "Courts et gris", none: "Aucun" },
    position: "Position sur la feuille",
    options: "Impression",
    fields: {
      gapMm: "Espace",
      thicknessMm: "Épaisseur",
      fromCardMm: "Distance à la carte",
      fromPageMm: "Distance au bord de la feuille",
      offsetXMm: "Décalage vers la droite",
      offsetYMm: "Décalage vers le haut",
      backOffsetXMm: "Décalage du verso vers la droite",
      backOffsetYMm: "Décalage du verso vers le haut",
    },
    duplex: "Recto verso",
    duplexHint:
      "Retourne la feuille sur le bord long. Une carte à une seule face reçoit le dos classique, ou le tien.",
    rulerShort: "Mire de 50 mm",
    light: "Fichier léger",
    lightHint: "Images en JPEG de haute qualité : un fichier bien plus petit, créé plus vite",
    back: {
      choose: "Choisir un autre dos",
      change: "Changer le dos",
      classic: "Reprendre le dos classique",
      current: "Dos choisi",
      failed: "Cette image ne s'ouvre pas : prends un fichier PNG, JPEG ou WebP de moins de 20 Mo.",
    },
    ruler: "Mire de 50 mm sur la première feuille, pour vérifier l'échelle",
    resetMassicot: "Reprendre les valeurs de Massicot",
    resetDesktop: "Reprendre celles de l'application de bureau (0,508 mm)",
    fixed: "Feuille A4, 9 cartes de 63,5 × 88,9 mm : la taille réelle des cartes ne change pas.",
    preview: "Aperçu de la feuille",
    enlarge: "Agrandir l'aperçu",
    enlargeFailed: "L'aperçu en grand n'a pas pu être dessiné. Ferme, puis réessaie.",
    close: "Fermer",
    page: (index: number, total: number) => `Page ${index} sur ${total}`,
    previous: "Page précédente",
    next: "Page suivante",
    range: (label: string, min: string, max: string) =>
      `${label} : écris une valeur entre ${min} et ${max} mm.`,
    problems: {
      page: "Les cartes sortent de la feuille : réduis l'espace ou le décalage.",
      marks:
        "Il n'y a plus de place pour les traits : réduis l'espace, le décalage ou les distances.",
      overlap: "Les traits se recouvrent : choisis un espace plus grand que leur épaisseur.",
    },
  },
  export: {
    title: "Créer le PDF",
    profile: "Réglage de coupe",
    profiles: {
      massicot: "Massicot (cartes collées)",
      custom: "Personnalisé",
    },
    profileNames: { massicot: "Massicot", custom: "Personnalisé" },
    showOptions: "Voir les réglages",
    hideOptions: "Replier les réglages",
    deck: (cards: number, multiples: number, tokens: number) =>
      [
        `${plural(cards, "carte", "cartes")} au total`,
        `${multiples} en plusieurs exemplaires`,
        plural(tokens, "jeton", "jetons"),
      ].join(" · "),
    summary: (cards: number, faces: number, sheets: number) =>
      [
        plural(cards, "carte prête", "cartes prêtes"),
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
    assembling: "Mise en page du PDF",
    progress: (done: number, total: number) => `${plural(done, "image", "images")} sur ${total}`,
    done: "PDF prêt. Imprime-le à 100 %, sans ajustement.",
    open: "Ouvrir le PDF",
    tabBlocked:
      "Ton navigateur a bloqué l'onglet : clique sur « Ouvrir le PDF », ou autorise les fenêtres pour ce site.",
    stopped: "Création arrêtée.",
    changed: "La liste a changé pendant la création : relance le PDF.",
    failed: "Le PDF n'a pas pu être créé. La liste est conservée : réessaie dans un instant.",
    failedCard: (name: string) =>
      `Le PDF n'a pas pu être créé : l'image de « ${name} » manque. Réessaie dans un instant, ou choisis un autre visuel pour cette carte.`,
    failedHelper:
      "Ce deck contient des visuels de Gatherer ou de Wizards. Ouvre le site avec son lanceur pour créer le PDF.",
  },
} as const;
