/** Un deck inventé, au format des fichiers de l'application de bureau. */
const scryfall = (id: string, name: string, more: object = {}) => ({
  object: "card",
  id,
  oracle_id: `o-${name}`,
  name,
  lang: "fr",
  set: "abc",
  set_name: "Essai",
  collector_number: "1",
  type_line: "Artifact",
  mana_cost: "{1}",
  layout: "normal",
  image_status: "highres_scan",
  image_uris: images(id),
  prices: {},
  ...more,
});
const images = (id: string) => ({
  png: `https://cards.scryfall.io/png/${id}.png`,
  normal: `https://cards.scryfall.io/normal/${id}.jpg`,
});
const twoFaces = (id: string, set: string) =>
  scryfall(id, "Jour // Nuit", {
    set,
    image_uris: undefined,
    layout: "transform",
    card_faces: ["Jour", "Nuit"].map((name) => ({
      name,
      type_line: "Creature",
      mana_cost: "",
      image_uris: images(`${id}-${name}`),
    })),
  });
export const GATHERER_ID = "ab".repeat(32);
export const GATHERER_URL = `https://gatherer-static.wizards.com/Cards/medium/${"cd".repeat(32)}.png`;
const gatherer = {
  kind: "CardData",
  id: GATHERER_ID,
  resourceId: GATHERER_ID,
  oracle_id: "anneau essai",
  name: "Anneau d'essai",
  oracleTypeLine: "Artifact",
  lang: "fr",
  set: "XYZ",
  set_name: "Autre essai",
  collector_number: "42",
  image_uris: { png: GATHERER_URL, normal: GATHERER_URL, large: GATHERER_URL },
};
const own = {
  id: "custom-1",
  name: "Carte perso",
  lang: "custom",
  set: "custom",
  collector_number: "",
  image_uris: { png: `custom-asset:${"0".repeat(64)}.png` },
};
const item = (name: string, quantity: number, board: string, candidates: object[], more = {}) => ({
  kind: board === "token" ? "token" : "card",
  name,
  quantity,
  board,
  candidates,
  selected: candidates[0],
  warning: "",
  face_mode: "both",
  copy_printing_ids: [],
  ...more,
});

const cards = [
  item("Anneau essai", 3, "mainboard", [gatherer, scryfall("s1", "Anneau essai")], {
    copy_printing_ids: [GATHERER_ID, "s1", GATHERER_ID],
  }),
  item("Chef essai", 1, "commander", [scryfall("s2", "Chef essai", { set: "def", digital: true })]),
  item("Jour // Nuit", 1, "mainboard", [twoFaces("d1", "aaa"), twoFaces("d2", "bbb")], {
    selected: { id: "mixed-1", mixed_face_source_ids: ["d1", "d2"], card_faces: [] },
    face_mode: "face2",
  }),
  item("Carte perso", 1, "mainboard", [own]),
  item("Objet essai", 0, "mainboard", [own, scryfall("s3", "Objet essai")]),
  item("Plan B", 2, "sideboard", [
    scryfall("s5", "Plan B", { image_status: "placeholder" }),
    scryfall("s4", "Plan B"),
  ]),
];
const tokens = [
  item("Jeton essai", 2, "token", [
    scryfall("t1", "Jeton essai", { layout: "token", set: "tabc", type_line: "Token" }),
  ]),
];

/** Écrit comme Python : une espace après chaque virgule et chaque deux-points de l'en-tête. */
export const desktopFile = (changes: object = {}) =>
  `{"version": 1, ${JSON.stringify({
    source: "",
    url: "",
    is_url: false,
    include_tokens: true,
    languages: ["fr"],
    output: "",
    pdf_name: "essai.pdf",
    auto_pdf_name: "essai.pdf",
    custom_back: "",
    pending: null,
    partial_cards: [],
    partial_tokens: [],
    deck: { rows: [], cards, tokens, languages: ["fr"], include_tokens: true },
    ...changes,
  }).slice(1)}`;
