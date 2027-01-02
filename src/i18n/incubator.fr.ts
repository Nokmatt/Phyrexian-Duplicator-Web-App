const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

export type IncubatorTexts = {
  newCard: string;
  modes: { draw: string; image: string };
  from: Record<
    "label" | "placeholder" | "found" | "start" | "photo" | "naming" | "comparing",
    string
  >;
  straighten: Record<
    "open" | "title" | "hint" | "photo" | "crossed" | "apply" | "cancel",
    string
  > & { corners: readonly string[] };
  open: string;
  source: Record<
    | "arts"
    | "french"
    | "frenchHint"
    | "english"
    | "englishHint"
    | "reading"
    | "unknown"
    | "network"
    | "translating"
    | "proposed"
    | "onlyEnglish",
    string
  >;
  editions: Record<
    | "card"
    | "part"
    | "symbol"
    | "symbolOfCard"
    | "anvil"
    | "today"
    | "follow"
    | "loading"
    | "failed"
    | "retry",
    string
  > & {
    detail: (code: string, year: string, era: string) => string;
    eras: Record<"1993" | "1997" | "2003" | "2015" | "future", string>;
  };
  layers: Record<
    | "title"
    | "drag"
    | "pick"
    | "chosen"
    | "ownColor"
    | "partColor"
    | "swatches"
    | "firstColor"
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
    colors: Record<
      | "white"
      | "silver"
      | "black"
      | "brown"
      | "gold"
      | "orange"
      | "red"
      | "pink"
      | "violet"
      | "blue"
      | "cyan"
      | "green",
      string
    >;
    full: (count: number) => string;
    parts: Record<
      | "border"
      | "frame"
      | "line"
      | "art"
      | "crown"
      | "nameBar"
      | "secondBar"
      | "secondName"
      | "sideMark"
      | "otherFace"
      | "colorDot"
      | "typeBar"
      | "textBox"
      | "badge"
      | "statsBox"
      | "name"
      | "cost"
      | "type"
      | "symbol"
      | "text"
      | "stats"
      | "stamp"
      | "artist"
      | "notice",
      string
    >;
    add: string;
    addNamed: (name: string) => string;
    delete: (name: string) => string;
    /** Referme les réglages d'un élément : ceux de la carte reviennent. */
    whole: string;
    noticeHint: string;
    letters: Record<
      | "text"
      | "font"
      | "firstFont"
      | "otherFont"
      | "fontName"
      | "size"
      | "autoSize"
      | "outlineColor"
      | "outlineWidth",
      string
    >;
    kinds: { text: string; image: string };
    hide: (name: string) => string;
    only: (name: string) => string;
    showAll: string;
    lock: (name: string) => string;
    fields: Record<"text" | "color" | "opacity" | "size" | "x" | "y" | "angle", string>;
    channels: { red: string; green: string; blue: string };
  };
  edit: (name: string) => string;
  remake: Record<
    | "reading"
    | "english"
    | "proposed"
    | "failed"
    | "noMatch"
    | "moved"
    | "apply"
    | "replace"
    | "all"
    | "cancel",
    string
  > & {
    target: (name: string) => string;
    missing: (name: string) => string;
  };
  editor: {
    preview: (name: string) => string;
    undo: string;
    redo: string;
    empty: string;
    fields: Record<
      | "secondName"
      | "otherFace"
      | "colorDot"
      | "cost"
      | "typeText"
      | "rules"
      | "flavor"
      | "stats"
      | "artist",
      string
    >;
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
    /** Les deux groupes repliés quand rien n'est choisi. */
    allTexts: string;
    finish: string;
    artTitle: string;
    chooseArt: string;
    changeArt: string;
    pasteHint: string;
    artDpi: (dpi: number) => string;
    artFile: (width: number, height: number) => string;
    artPlaced: (width: number, height: number) => string;
    zoom: string;
    position: { x: string; y: string };
    style: string;
    noStyle: string;
    layout: string;
    layouts: {
      framed: string;
      longText: string;
      shortText: string;
      column: string;
      token: string;
      extendedArt: string;
      fullArt: string;
      battle: string;
    };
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
    sideMark: string;
    noSide: string;
    sideMarks: Record<
      | "triangle"
      | "back"
      | "modalFront"
      | "modalBack"
      | "sun"
      | "moon"
      | "compass"
      | "land"
      | "spark"
      | "flame"
      | "fanClosed"
      | "fanOpen",
      string
    >;
    borderless: string;
    inverted: string;
    rarity: string;
    rarities: Record<"common" | "uncommon" | "rare" | "mythic", string>;
    veil: string;
    /** Écrits sur la carte. */
    notice: string;
    warnings: {
      title: string;
      cost: string;
      symbols: (codes: string) => string;
      tooLong: Record<"name" | "type" | "text" | "stats", string>;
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
  ruleForm: {
    title: string;
    forms: Record<"plain" | "walker" | "saga" | "class" | "levels" | "adventure" | "land", string>;
    creatureSaga: string;
    intro: Record<"saga" | "class" | "levels" | "adventure", string>;
    rest: string;
    head: Record<"walker" | "saga" | "class" | "levels" | "adventure", string>;
    row: Record<"walker" | "saga" | "class" | "levels" | "adventure", (number: number) => string>;
    add: Record<"walker" | "saga" | "class" | "levels", string>;
    name: string;
    kind: string;
    stats: string;
    text: string;
    passive: string;
    up: (row: string) => string;
    down: (row: string) => string;
    remove: (row: string) => string;
    raw: string;
    mana: string;
    any: string;
    manaNames: Record<"W" | "U" | "B" | "R" | "G" | "C", string>;
  };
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
  addOwn: string;
  keep: string;
  added: (quantity: number, name: string) => string;
  kept: (name: string) => string;
  seeDeck: string;
  mine: string;
  count: (cards: number) => string;
  empty: string;
  addNamed: (name: string) => string;
  remove: (name: string) => string;
  removeConfirm: (name: string) => string;
  /** La fenêtre des illustrations officielles. */
  arts: {
    title: (name: string) => string;
    loading: string;
    count: (count: number) => string;
    none: string;
    search: string;
    failed: string;
    retry: string;
    lost: string;
    unknownArtist: string;
    sources: string;
    compare: string;
    local: string;
    best: (source: string, width: number, height: number) => string;
    close: string;
  };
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
  effects: {
    title: string;
    mood: string;
    moods: Record<"none" | "shadow" | "vivid" | "fire" | "ice" | "old" | "mono", string>;
    more: string;
    color: string;
    names: Record<
      | "vignette"
      | "light"
      | "contrast"
      | "saturation"
      | "warmth"
      | "sharpness"
      | "sepia"
      | "grain"
      | "glow",
      string
    >;
  };
  addOfficial: { title: string; name: string; hint: string };
  addCard: { title: string; name: string; type: string; noType: string; unnamed: string };
  errors: Record<
    | "name"
    | "nameFormat"
    | "image"
    | "quantity"
    | "storage"
    | "file"
    | "card"
    | "unknown"
    | "several"
    | "photo"
    | "network",
    string
  >;
};

export const incubatorFr: IncubatorTexts = {
  newCard: "Créer une carte à toi",
  source: {
    arts: "Illustrations officielles",
    french: "Texte français",
    frenchHint: "Écrit le texte français de cette carte",
    english: "Texte anglais",
    englishHint: "Écrit le texte anglais de cette carte",
    reading: "Lecture de la carte…",
    unknown: "Aucune vraie carte ne porte ce nom.",
    network: "Scryfall ne répond pas. Réessaie dans un instant.",
    translating: "Aucun texte français imprimé : traduction en cours…",
    proposed:
      "Aucun texte français imprimé pour cette carte : voici une traduction proposée, à relire.",
    onlyEnglish: "Aucun texte français imprimé pour cette carte : le texte est en anglais.",
  },
  editions: {
    card: "Style de la carte, par édition",
    part: "Style de cette partie, par édition",
    symbol: "Symbole d'extension",
    symbolOfCard: "Celui de la carte",
    anvil: "Notre enclume",
    today: "Cadre d'aujourd'hui",
    follow: "Comme la carte",
    loading: "Lecture des éditions…",
    failed: "La liste des éditions n'a pas pu se charger.",
    retry: "Réessayer",
    detail: (code: string, year: string, era: string) => `${code} · ${year} · ${era}`,
    eras: {
      "1993": "premier cadre",
      "1997": "cadre classique",
      "2003": "cadre de 2003",
      "2015": "cadre récent",
      future: "cadre du futur",
    },
  },
  layers: {
    parts: {
      border: "Bord",
      frame: "Cadre",
      line: "Filet de couleur",
      art: "Illustration",
      crown: "Couronne",
      nameBar: "Contour du nom",
      secondBar: "Contour du second nom",
      secondName: "Second nom",
      sideMark: "Flèche de double face",
      otherFace: "Rappel de l'autre face",
      colorDot: "Pastille de couleur",
      typeBar: "Contour du type",
      textBox: "Fond du texte",
      badge: "Symbole spécial",
      statsBox: "Contour de la force",
      name: "Nom",
      cost: "Coût de mana",
      type: "Type",
      symbol: "Symbole d'extension",
      text: "Texte",
      stats: "Force et endurance",
      stamp: "Pastille brillante",
      artist: "Artiste",
      notice: "Mention « non officielle »",
    },
    add: "Ajouter une partie de carte",
    addNamed: (name: string) => `Ajouter : ${name}`,
    delete: (name: string) => `Supprimer ${name}`,
    whole: "Toute la carte",
    noticeHint:
      "Déplace-la, colore-la, change sa police. Même masquée ici, elle reste sur la carte exportée et imprimée.",
    letters: {
      text: "Texte de ce calque",
      font: "Police",
      firstFont: "Police d'origine",
      otherFont: "Une police de ton ordinateur…",
      fontName: "Nom exact de la police",
      size: "Taille de la police",
      autoSize: "Taille automatique",
      outlineColor: "Couleur du contour",
      outlineWidth: "Épaisseur du contour",
    },
    drag: "Glisse pour changer l'ordre",
    pick: "Clique sur une partie de la carte ou sur un calque : ses réglages s'ouvrent ici. Un clic à côté les referme.",
    chosen: "Élément choisi",
    ownColor: "Couleur personnalisée",
    partColor: "Couleur à la main",
    swatches: "Couleur",
    firstColor: "Couleur d'origine",
    colors: {
      white: "Blanc",
      silver: "Argent",
      black: "Noir",
      brown: "Brun",
      gold: "Or",
      orange: "Orange",
      red: "Rouge",
      pink: "Rose",
      violet: "Violet",
      blue: "Bleu",
      cyan: "Bleu clair",
      green: "Vert",
    },
    title: "Calques",
    addText: "Ajouter un texte",
    addImage: "Poser une image",
    sample: "Ton texte",
    full: (count: number) => `${count} calques au plus par face.`,
    kinds: { text: "Texte vide", image: "Image" },
    hide: (name: string) => `Masquer ${name}`,
    only: (name: string) => `Afficher seulement ${name}`,
    showAll: "Réafficher les autres calques",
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
    found: "Cartes trouvées",
    start: "Rechercher",
    photo: "Reconnaître une image",
    naming: "Lecture du nom sur l'image…",
    comparing: "Recherche de l'édition de cette image…",
  },
  modes: { draw: "Dessiner la carte", image: "Partir d'une image" },
  open: "Ouvrir un fichier",
  edit: (name: string) => `Modifier ${name}`,
  remake: {
    reading: "Lecture du texte de la carte…",
    missing: (name: string) => `Ta carte prendra la place de ${name} dans le deck.`,
    target: (name: string) =>
      `Tu refais ${name}, qui est dans le deck : remplace son visuel, ou ajoute une carte à part.`,
    english:
      "Aucun texte français imprimé trouvé pour cette carte : le texte est en anglais. Tu peux le modifier.",
    failed: "Le texte de la carte n'a pas pu être lu. Tu peux l'écrire toi-même.",
    proposed:
      "Aucun texte français imprimé pour cette carte : voici une traduction proposée, à relire.",
    noMatch:
      "Je ne suis pas sûr de l'édition de ton image : voici la plus proche. Tu peux en choisir une autre dans « Illustrations officielles ».",
    moved: "Cette carte n'est plus à sa place dans le deck : le visuel est gardé dans tes cartes.",
    apply: "Mettre dans le deck",
    replace: "Remplacer le visuel",
    all: "Tous les exemplaires",
    cancel: "Créer une autre carte",
  },
  editor: {
    preview: (name: string) => (name ? `Aperçu de ${name}` : "Aperçu de la carte"),
    undo: "Annuler",
    redo: "Rétablir",
    empty: "Vider",
    fields: {
      secondName: "Second nom (facultatif)",
      otherFace: "Rappel de l'autre face",
      colorDot: "Pastille de couleur",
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
    allTexts: "Tous les textes",
    finish: "Couleurs et finitions",
    artTitle: "Illustration",
    chooseArt: "Choisir l'illustration",
    changeArt: "Changer l'illustration",
    pasteHint: "ou colle-la, ou dépose-la ici",
    artDpi: (dpi: number) => `Illustration à ${dpi} DPI`,
    artFile: (width: number, height: number) => `Fichier : ${width} × ${height} px`,
    artPlaced: (width: number, height: number) => `Sur la carte : ${width} × ${height} px`,
    zoom: "Zoom",
    position: { x: "Gauche ou droite", y: "Haut ou bas" },
    style: "Présentation d'une autre de tes cartes",
    noStyle: "Choisir une carte",
    layout: "Présentation",
    layouts: {
      framed: "Avec cadre",
      longText: "Texte long",
      shortText: "Peu de texte",
      column: "En colonne",
      token: "Jeton",
      extendedArt: "Art étendu",
      fullArt: "Grande illustration",
      battle: "Bataille couchée",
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
    sideMark: "Carte double face",
    noSide: "Une seule face",
    sideMarks: {
      triangle: "Flèche, recto",
      back: "Flèche, verso",
      modalFront: "Deux faces au choix, recto",
      modalBack: "Deux faces au choix, verso",
      sun: "Soleil, recto",
      moon: "Lune, verso",
      compass: "Boussole, recto",
      land: "Montagne, verso",
      spark: "Étincelle, recto",
      flame: "Flamme, verso",
      fanClosed: "Éventail fermé, recto",
      fanOpen: "Éventail ouvert, verso",
    },
    borderless: "Sans bord",
    inverted: "Cadre sombre",
    rarity: "Rareté",
    rarities: { common: "Commune", uncommon: "Peu commune", rare: "Rare", mythic: "Mythique" },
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
  ruleForm: {
    title: "Modèle",
    forms: {
      plain: "Ordinaire",
      walker: "Planeswalker",
      saga: "Saga",
      class: "Classe",
      levels: "Montée de niveau",
      adventure: "Aventure",
      land: "Terrain",
    },
    creatureSaga: "Créature-saga",
    intro: {
      saga: "Rappel, au-dessus des chapitres",
      class: "Premier niveau",
      levels: "Avant les niveaux",
      adventure: "Texte de la créature",
    },
    rest: "Après les chapitres",
    head: {
      walker: "Coût de loyauté",
      saga: "Chapitres",
      class: "Coût du niveau",
      levels: "Niveaux",
      adventure: "Coût",
    },
    row: {
      walker: (number: number) => `Capacité ${number}`,
      saga: (number: number) => `Chapitre ${number}`,
      class: (number: number) => `Niveau ${number + 1}`,
      levels: (number: number) => `Palier ${number}`,
      adventure: () => "Aventure",
    },
    add: {
      walker: "Ajouter une capacité",
      saga: "Ajouter un chapitre",
      class: "Ajouter un niveau",
      levels: "Ajouter un palier",
    },
    name: "Nom",
    kind: "Type",
    stats: "Force et endurance",
    text: "Texte",
    passive: "Sans coût : laisse vide",
    up: (row: string) => `Monter : ${row}`,
    down: (row: string) => `Descendre : ${row}`,
    remove: (row: string) => `Supprimer : ${row}`,
    raw: "Tout le texte, à la main",
    mana: "Mana produit",
    any: "Au choix",
    manaNames: { W: "Blanc", U: "Bleu", B: "Noir", R: "Rouge", G: "Vert", C: "Incolore" },
  },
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
  addOwn: "Ajouter une carte personnalisée",
  keep: "Garder sans l'ajouter",
  added: (quantity: number, name: string) => `${quantity} × ${name} dans le deck.`,
  kept: (name: string) => `${name} est dans tes cartes.`,
  seeDeck: "Voir le deck",
  mine: "Tes cartes",
  count: (cards: number) => plural(cards, "carte", "cartes"),
  empty: "Aucune carte à toi pour l'instant.",
  addNamed: (name: string) => `Ajouter au deck : ${name}`,
  remove: (name: string) => `Supprimer ${name} de tes cartes`,
  removeConfirm: (name: string) =>
    `Supprimer « ${name} » ? Les decks qui l'utilisent n'auront plus son image.`,
  arts: {
    title: (name: string) => `Illustrations de ${name}`,
    loading: "Recherche des illustrations",
    count: (count: number) => `${count} ${count > 1 ? "illustrations" : "illustration"}`,
    none: "Scryfall n'a aucune illustration de cette carte.",
    search: "Artiste ou extension",
    failed: "Scryfall ne répond pas.",
    retry: "Réessayer",
    lost: "Cette illustration n'est pas arrivée. Réessaie, ou choisis-en une autre.",
    unknownArtist: "Artiste inconnu",
    sources: "Autres sources et tirages",
    compare:
      "Comparer avec vos fichiers autorisés de cette même illustration, sans texte ni cadre. Le plus grand nombre de pixels est retenu.",
    local: "Fichier local",
    best: (source, width, height) => `Utiliser · ${source} · ${width} × ${height} px`,
    close: "Fermer",
  },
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
  effects: {
    title: "Effets",
    mood: "Ambiance",
    moods: {
      none: "Aucune",
      shadow: "Ombre autour",
      vivid: "Éclatante",
      fire: "Feu",
      ice: "Glace",
      old: "Vieille carte",
      mono: "Noir et blanc",
    },
    more: "Régler chaque effet",
    color: "Couleur de la lueur",
    names: {
      vignette: "Vignettage noir",
      light: "Luminosité",
      contrast: "Contraste",
      saturation: "Saturation",
      warmth: "Froid ou chaud",
      sharpness: "Netteté",
      sepia: "Sépia",
      grain: "Grain",
      glow: "Lueur",
    },
  },
  addOfficial: {
    title: "Ajouter une carte",
    name: "Nom de la carte",
    hint: "En français ou en anglais. Ses visuels viennent de Scryfall, de Gatherer et de Wizards.",
  },
  addCard: {
    title: "Ajouter une carte personnalisée",
    name: "Nom (facultatif)",
    type: "Type (facultatif)",
    noType: "Non précisé",
    unnamed: "Carte personnelle",
  },
  errors: {
    name: "Donne un nom à la carte.",
    unknown: "Aucune carte ne porte ce nom. Vérifie l'orthographe.",
    several: "Aucune carte ne porte exactement ce nom : choisis la tienne dans la liste.",
    photo:
      "Je n'ai pas reconnu le nom de cette carte. Écris-le, puis « Rechercher » : l'image servira à retrouver la bonne édition.",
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
};
