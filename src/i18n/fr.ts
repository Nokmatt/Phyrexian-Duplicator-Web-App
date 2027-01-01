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
  | "vaultTooLarge";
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
      label: string;
      reading: (site: string) => string;
      moxfield: string;
      openMoxfield: string;
      paste: string;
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
  incubator: {
    newCard: string;
    modes: { draw: string; image: string };
    from: { label: string; placeholder: string; start: string };
    straighten: Record<
      "open" | "title" | "hint" | "photo" | "crossed" | "apply" | "cancel",
      string
    > & { corners: readonly string[] };
    open: string;
    layers: Record<
      | "title"
      | "addText"
      | "addImage"
      | "sample"
      | "visible"
      | "hidden"
      | "locked"
      | "unlocked"
      | "lockedHint"
      | "outline"
      | "shape"
      | "flip"
      | "up"
      | "down"
      | "copy"
      | "reset"
      | "remove",
      string
    > & {
      shapes: { whole: string; rounded: string; circle: string };
      full: (count: number) => string;
      kinds: { text: string; image: string };
      hide: (name: string) => string;
      lock: (name: string) => string;
      fields: Record<"text" | "color" | "opacity" | "size" | "x" | "y" | "angle", string>;
      channels: { red: string; green: string; blue: string };
    };
    edit: (name: string) => string;
    remake: Record<"reading" | "english" | "failed" | "moved" | "apply" | "cancel", string> & {
      target: (name: string) => string;
      missing: (name: string) => string;
    };
    editor: {
      preview: (name: string) => string;
      undo: string;
      redo: string;
      empty: string;
      fields: Record<"cost" | "typeText" | "rules" | "flavor" | "stats" | "artist", string>;
      rulesHint: string;
      loyalty: string;
      defense: string;
      loyaltyHint: string;
      face: string;
      addBack: string;
      export: string;
      exportHint: string;
      conflict: { text: string; keep: string; take: string };
      removeBack: string;
      chooseArt: string;
      changeArt: string;
      pasteHint: string;
      artDpi: (dpi: number) => string;
      zoom: string;
      position: { x: string; y: string };
      style: string;
      noStyle: string;
      layout: string;
      layouts: { framed: string; longText: string; column: string; fullArt: string };
      color: string;
      colors: Record<
        | "auto"
        | "white"
        | "blue"
        | "black"
        | "red"
        | "green"
        | "gold"
        | "artifact"
        | "land"
        | "custom",
        string
      >;
      tint: string;
      split: string;
      secondTint: string;
      crown: string;
      veil: string;
      /** Écrits sur la carte. */
      notice: string;
      warnings: {
        title: string;
        cost: string;
        symbols: (codes: string) => string;
        tooLong: Record<"name" | "type" | "text" | "stats", string>;
        blurry: (dpi: number) => string;
        font: string;
        contrast: string;
        draft: string;
      };
    };
    image: string;
    front: string;
    back: string;
    choose: (face: string) => string;
    change: (face: string) => string;
    drop: string;
    name: string;
    type: string;
    types: Record<
      | "creatures"
      | "planeswalkers"
      | "battles"
      | "instants"
      | "sorceries"
      | "artifacts"
      | "enchantments"
      | "lands"
      | "tokens"
      | "kindred"
      | "planes"
      | "phenomena"
      | "schemes"
      | "conspiracies"
      | "dungeons"
      | "vanguards",
      string
    >;
    quantity: string;
    double: string;
    hint: string;
    addToDeck: string;
    keep: string;
    added: (quantity: number, name: string) => string;
    kept: (name: string) => string;
    seeDeck: string;
    mine: string;
    count: (cards: number) => string;
    empty: string;
    add: string;
    addNamed: (name: string) => string;
    remove: (name: string) => string;
    removeConfirm: (name: string) => string;
    myCards: {
      download: string;
      downloadNamed: (name: string) => string;
      downloadFailed: (name: string) => string;
      backSuffix: string;
      search: string;
      searchPlaceholder: string;
      order: string;
      orders: { date: string; name: string };
      noneFound: string;
    };
    errors: Record<
      | "name"
      | "nameFormat"
      | "image"
      | "quantity"
      | "storage"
      | "file"
      | "card"
      | "unknown"
      | "network",
      string
    >;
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
    listHint:
      "Une carte par ligne, en français ou en anglais, ou le lien d'un deck. Exemple : 4 Sol Ring",
    openFile: "Ouvrir un fichier",
    openFileHint: "Dépose un fichier .txt, .dec, .csv ou .mtga sur le champ, ou choisis-le.",
    restorePrevious: "Reprendre l'ancienne liste",
    fileLoaded: "Fichier chargé dans la liste.",
    link: {
      label: "Lecture du deck…",
      reading: (site: string) => `${site} · lecture du deck`,
      moxfield:
        "Moxfield n'a pas donné ce deck. Sur Moxfield, ouvre « More », puis « Export », copie la liste et reviens la coller ici.",
      openMoxfield: "Ouvrir le deck sur Moxfield",
      paste: "Coller la liste",
      errors: {
        helper: (site: string) =>
          `Un lien ${site} se lit seulement avec l'aide locale, sur ton PC. Copie la liste depuis le site et colle-la ici.`,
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
      title: "Une extension pour tout le deck",
      choose: "Choisir",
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
  incubator: {
    newCard: "Créer une carte à toi",
    layers: {
      title: "Calques",
      addText: "Ajouter un texte",
      addImage: "Poser une image",
      sample: "Ton texte",
      full: (count: number) => `${count} calques au plus par face.`,
      kinds: { text: "Texte vide", image: "Image" },
      hide: (name: string) => `Masquer ${name}`,
      lock: (name: string) => `Verrouiller ${name}`,
      visible: "Visible",
      hidden: "Masqué",
      locked: "Verrouillé",
      unlocked: "Modifiable",
      lockedHint: "Ce calque est verrouillé. Ouvre le cadenas pour le modifier.",
      outline: "Contour",
      shape: "Découpe",
      shapes: { whole: "Entière", rounded: "Coins ronds", circle: "En cercle" },
      flip: "Retourner en miroir",
      up: "Vers l'avant",
      down: "Vers l'arrière",
      copy: "Dupliquer",
      reset: "Réglages de départ",
      remove: "Retirer",
      fields: {
        text: "Texte du calque",
        color: "Couleur du texte",
        opacity: "Opacité",
        size: "Taille",
        x: "Position horizontale",
        y: "Position verticale",
        angle: "Angle",
      },
      channels: { red: "Rouge", green: "Vert", blue: "Bleu" },
    },
    straighten: {
      open: "Redresser la photo",
      title: "Redresser la photo",
      hint: "Place les quatre poignées sur les coins de la carte, au doigt, à la souris ou avec les flèches.",
      photo: "Photo de la carte",
      crossed: "Ces quatre coins ne forment pas une carte. Remets-les dans l'ordre.",
      apply: "Mettre à plat",
      cancel: "Garder l'image comme avant",
      corners: ["Coin haut gauche", "Coin haut droit", "Coin bas droit", "Coin bas gauche"],
    },
    from: {
      label: "Partir d'une carte existante",
      placeholder: "Nom français ou anglais",
      start: "Reprendre",
    },
    modes: { draw: "Dessiner la carte", image: "Partir d'une image" },
    open: "Ouvrir un fichier",
    edit: (name: string) => `Modifier ${name}`,
    remake: {
      reading: "Lecture du texte de la carte…",
      missing: (name: string) => `Ta carte prendra la place de ${name} dans le deck.`,
      target: (name: string) => `Ce visuel remplacera celui de ${name} dans le deck.`,
      english:
        "Aucun texte français imprimé trouvé pour cette carte : le texte est en anglais. Tu peux le modifier.",
      failed: "Le texte de la carte n'a pas pu être lu. Tu peux l'écrire toi-même.",
      moved:
        "Cette carte n'est plus à sa place dans le deck : le visuel est gardé dans tes cartes.",
      apply: "Mettre dans le deck",
      cancel: "Créer une autre carte",
    },
    editor: {
      preview: (name: string) => (name ? `Aperçu de ${name}` : "Aperçu de la carte"),
      undo: "Annuler",
      redo: "Rétablir",
      empty: "Vider",
      fields: {
        cost: "Coût de mana",
        typeText: "Ligne de type",
        rules: "Texte de règles",
        flavor: "Texte d'ambiance",
        stats: "Force et endurance",
        artist: "Artiste",
      },
      loyalty: "Loyauté",
      defense: "Défense",
      loyaltyHint: "Capacité de loyauté : commence la ligne par +1 :, 0 : ou -2 :.",
      face: "Face",
      addBack: "Ajouter un verso",
      export: "Exporter",
      exportHint: "Un fichier à rouvrir ici ou sur un autre appareil, avec tous les réglages",
      conflict: {
        text: "Un autre onglet a modifié cette carte aussi. Quelle version veux-tu garder ?",
        keep: "Celle de cet onglet",
        take: "Celle de l'autre onglet",
      },
      removeBack: "Retirer le verso",
      rulesHint: "Symboles entre accolades : {T}, {2}, {R}. Italique entre deux étoiles : *mot*.",
      chooseArt: "Choisir l'illustration",
      changeArt: "Changer l'illustration",
      pasteHint: "ou colle-la, ou dépose-la ici",
      artDpi: (dpi: number) => `Illustration à ${dpi} DPI`,
      zoom: "Zoom",
      position: { x: "Gauche ou droite", y: "Haut ou bas" },
      style: "Présentation d'une autre de tes cartes",
      noStyle: "Choisir une carte",
      layout: "Présentation",
      layouts: {
        framed: "Avec cadre",
        longText: "Texte long",
        column: "En colonne",
        fullArt: "Grande illustration",
      },
      color: "Couleur",
      colors: {
        auto: "Selon le coût",
        white: "Blanc",
        blue: "Bleu",
        black: "Noir",
        red: "Rouge",
        green: "Vert",
        gold: "Multicolore",
        artifact: "Incolore",
        land: "Terrain",
        custom: "Ma couleur",
      },
      tint: "Couleur du cadre",
      split: "Deux couleurs",
      secondTint: "Couleur de droite",
      crown: "Couronne de légende",
      veil: "Opacité des fonds de texte",
      notice: "Carte personnelle, non officielle",
      warnings: {
        title: "À vérifier",
        cost: "Ce coût de mana ne se lit pas. Exemple : 2RR ou {2}{R}{R}.",
        symbols: (codes: string) => `Sans dessin, écrit tel quel : ${codes}.`,
        tooLong: {
          name: "Le nom est trop long pour sa ligne.",
          type: "La ligne de type est trop longue.",
          text: "Le texte ne tient pas dans son cadre, même au plus petit corps lisible.",
          stats: "La force et l'endurance sont trop longues.",
        },
        blurry: (dpi: number) =>
          `Illustration à ${dpi} DPI : elle sera floue à l'impression. Réduis le zoom ou prends une image plus grande.`,
        contrast: "Le texte se lit mal sur ce fond. Augmente l'opacité des fonds de texte.",
        draft:
          "Le navigateur n'a pas pu garder ton brouillon, faute de place peut-être. Exporte ta carte avant de fermer la page.",
        font: "La police ou un symbole n'a pas pu se charger. Vérifie ta connexion, puis recharge la page.",
      },
    },
    image: "Image de la carte",
    front: "Recto",
    back: "Verso",
    choose: (face: string) => `Choisir une image : ${face}`,
    change: (face: string) => `Changer l'image : ${face}`,
    drop: "Clique, colle ou dépose un fichier PNG, JPEG ou WebP",
    name: "Nom",
    type: "Type",
    types: {
      creatures: "Créature",
      planeswalkers: "Planeswalker",
      battles: "Bataille",
      instants: "Éphémère",
      sorceries: "Rituel",
      artifacts: "Artefact",
      enchantments: "Enchantement",
      lands: "Terrain",
      tokens: "Token",
      kindred: "Parenté",
      planes: "Plan",
      phenomena: "Phénomène",
      schemes: "Machination",
      conspiracies: "Conspiration",
      dungeons: "Donjon",
      vanguards: "Avant-garde",
    },
    quantity: "Quantité",
    double: "Deux faces",
    hint: "L'image est centrée et coupée au format d'une carte. Elle reste sur cet appareil.",
    addToDeck: "Ajouter au deck",
    keep: "Garder sans l'ajouter",
    added: (quantity: number, name: string) => `${quantity} × ${name} dans le deck.`,
    kept: (name: string) => `${name} est dans tes cartes.`,
    seeDeck: "Voir le deck",
    mine: "Tes cartes",
    count: (cards: number) => plural(cards, "carte", "cartes"),
    empty: "Aucune carte à toi pour l'instant.",
    add: "Ajouter",
    addNamed: (name: string) => `Ajouter ${name} au deck`,
    remove: (name: string) => `Supprimer ${name} de tes cartes`,
    removeConfirm: (name: string) =>
      `Supprimer « ${name} » ? Les decks qui l'utilisent n'auront plus son image.`,
    myCards: {
      download: "Télécharger l'image",
      downloadNamed: (name: string) => `Télécharger l'image de ${name}`,
      downloadFailed: (name: string) =>
        `L'image de ${name} ne se lit plus : rien n'a été enregistré. Réessaie plus tard.`,
      backSuffix: "(verso)",
      search: "Chercher une carte par son nom",
      searchPlaceholder: "Chercher",
      order: "Trier les cartes",
      orders: { date: "Plus récentes", name: "Par nom" },
      noneFound: "Aucune de tes cartes ne porte ce nom.",
    },
    errors: {
      name: "Donne un nom à la carte.",
      unknown: "Aucune carte ne porte ce nom. Vérifie l'orthographe.",
      network: "Scryfall ne répond pas. Réessaie dans un instant.",
      card: "Ce fichier ne contient pas de carte exportée depuis Incubator.",
      nameFormat:
        "Ce nom ne peut pas s'écrire dans une liste : retire les crochets ou parenthèses de la fin.",
      image: "Choisis l'image de chaque face.",
      quantity: "La quantité va de 1 à 500.",
      storage:
        "Le navigateur n'a pas pu garder cette carte. Vérifie la place disponible, ou quitte la navigation privée.",
      file: "Cette image ne s'ouvre pas. Choisis un fichier PNG, JPEG ou WebP de 20 Mo au maximum.",
    },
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
