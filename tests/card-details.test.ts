import { expect, test } from "vitest";
import { readCardDetails } from "../src/adapters/card-details.ts";
import type { Card } from "../src/domain/card.ts";

const card: Card = {
  id: "sol-en",
  oracleId: "oracle-sol",
  name: "Sol Ring",
  set: "cmm",
  number: "1",
  lang: "en",
  typeLine: "Artifact",
  faces: [{ name: "Sol Ring", previewUrl: "sol", originalUrl: "sol" }],
};
const ENGLISH = {
  lang: "en",
  name: "Sol Ring",
  mana_cost: "{1}",
  type_line: "Artifact",
  oracle_text: "{T}: Add {C}{C}.",
  flavor_text: "Lost to time.",
  artist: "Mike Bierek",
  image_uris: { art_crop: "https://cards.scryfall.io/art_crop/sol.jpg" },
};
const FRENCH = {
  ...ENGLISH,
  lang: "fr",
  printed_name: "Anneau solaire",
  printed_type_line: "Artefact",
  printed_text: "{T} : Ajoutez {C}{C}.",
  flavor_text: "Perdu dans le temps.",
};

function site({ shown = [ENGLISH] as object[], french = [] as object[], art = 200 } = {}) {
  const asked: string[] = [];
  const fetch = (async (url: string) => {
    asked.push(url);
    if (url.includes("art_crop")) return new Response("image", { status: art });
    const data = url.includes("/search") ? french : shown;
    return data.length > 0
      ? Response.json({ data, not_found: [] })
      : new Response("{}", { status: 404 });
  }) as typeof globalThis.fetch;
  return { asked, options: { fetch, wait: async () => undefined } };
}

test("C13 : les niveaux collés reprennent les séparations Oracle, sans remplacer le français", async () => {
  const face = {
    ...FRENCH,
    set: "c13",
    printed_name: "Mage d’écho",
    printed_text: "Départ.NIVEAU 2-32/4{U} : Copiez.NIVEAU 4+2/5Deux fois.",
    oracle_text: "Level up\nLEVEL 2-3\n2/4\nCopy.\nLEVEL 4+\n2/5\nTwice.",
  };
  const details = await readCardDetails(card, 0, site({ shown: [face] }).options);
  expect(details?.rules).toBe(
    "Départ.\nNIVEAU 2-3\n2/4\n{U} : Copiez.\nNIVEAU 4+\n2/5\nDeux fois.",
  );
});
test("Gollum conserve sa créature et son aventure dans la langue choisie", async () => {
  const shown = [
    {
      ...FRENCH,
      card_faces: [
        {
          name: "Gollum, Silent Slinker",
          printed_name: "Gollum, furtif silencieux",
          type_line: "Legendary Creature — Halfling Horror",
          oracle_text: "Menace",
          printed_text: "Menace",
        },
        {
          name: "Meager Meal",
          type_line: "Sorcery — Adventure",
          mana_cost: "{B}",
          oracle_text: "Put a counter.",
        },
      ],
    },
  ];
  const { options } = site({ shown, french: shown });
  const fr = await readCardDetails(card, 0, options);
  expect(fr?.rules).toContain("Menace\nMaigre repas {B} — Rituel : aventure\nCiblez");
  expect(fr?.isFrench).toBe(true);
  expect((await readCardDetails(card, 0, { ...options, isEnglish: true }))?.rules).toContain(
    "Meager Meal",
  );
});
test("56 : le texte français imprimé passe avant l'anglais, l'illustration vient de la carte choisie", async () => {
  const { options } = site({ french: [{ ...FRENCH, printed_type_line: null }, FRENCH] });
  const details = await readCardDetails(card, 0, options);
  expect(details).toMatchObject({
    name: "Anneau solaire",
    cost: "{1}",
    typeText: "Artefact",
    rules: "{T} : Ajoutez {C}{C}.",
    flavor: "Perdu dans le temps.",
    artist: "Mike Bierek",
    isFrench: true,
  });
  expect(details?.art?.size).toBe(5);
});

test("56 : une carte déjà française se lit sans autre recherche", async () => {
  const { asked, options } = site({ shown: [FRENCH] });
  expect((await readCardDetails(card, 0, options))?.name).toBe("Anneau solaire");
  expect(asked.some((url) => url.includes("/search"))).toBe(false);
});

test("56 : sans français, le texte reste anglais et l'écran peut le dire", async () => {
  const { options } = site({ art: 500 });
  expect(await readCardDetails(card, 0, options)).toMatchObject({
    name: "Sol Ring",
    rules: "{T}: Add {C}{C}.",
    flavor: "Lost to time.",
    art: null,
    isFrench: false,
  });
});

test("56 : une carte introuvable ou illisible ne rend rien", async () => {
  expect(await readCardDetails(card, 0, site({ shown: [] }).options)).toBeNull();
  expect(await readCardDetails(card, 0, site({ shown: [{ lang: 3 }] }).options)).toBeNull();
});

test("56 : chaque face donne son texte, la force, la loyauté ou la défense", async () => {
  const shown = [
    {
      lang: "en",
      artist: "Essai",
      card_faces: [
        { name: "Man", power: "1", toughness: "2" },
        { name: "Walker", loyalty: "4", image_uris: ENGLISH.image_uris },
      ],
    },
  ];
  const double: Card = {
    ...card,
    name: "Man // Walker",
    faces: ["Man", "Walker"].map((name) => ({ name, previewUrl: name, originalUrl: name })),
  };
  expect(await readCardDetails(double, 0, site({ shown }).options)).toMatchObject({
    name: "Man",
    stats: "1/2",
    artist: "Essai",
    art: null,
  });
  expect(await readCardDetails(double, 1, site({ shown }).options)).toMatchObject({
    name: "Walker",
    stats: "4",
  });
});

test("56 : ce qui manque à un tirage français vient d'un autre, et la couleur d'une face sans coût reste", async () => {
  const shown = [{ ...FRENCH, mana_cost: "", printed_type_line: null, colors: ["U"] }];
  const details = await readCardDetails(card, 0, site({ shown, french: [FRENCH] }).options);
  expect(details).toMatchObject({ typeText: "Artefact", color: "blue" });
  const alone = await readCardDetails(card, 0, site({ shown }).options);
  expect(alone).toMatchObject({ name: "Anneau solaire", typeText: "Artefact" });
  expect((await readCardDetails(card, 0, site().options))?.color).toBe("auto");
});

test("56 : un nom resté anglais sur un tirage français se prend sur un autre tirage", async () => {
  const shown = [{ ...FRENCH, printed_name: "Sol Ring" }];
  const french = [...shown, FRENCH];
  expect((await readCardDetails(card, 0, site({ shown, french }).options))?.name).toBe(
    "Anneau solaire",
  );
  expect((await readCardDetails(card, 0, site({ shown }).options))?.name).toBe("Sol Ring");
});

test("69 : la deuxième moitié d'une carte à une seule image suit la première", async () => {
  const half = (part: object) => ({ ...part, printed_type_line: "Éphémère : aventure" });
  const giant = {
    lang: "fr",
    image_uris: ENGLISH.image_uris,
    card_faces: [
      {
        name: "Giant",
        printed_name: "Géant",
        mana_cost: "{2}{R}",
        type_line: "Creature",
        printed_type_line: "Créature : géant",
        printed_text: "Vigilance",
        power: "4",
        toughness: "3",
      },
      half({
        name: "Stomp",
        printed_name: "Piétinement",
        mana_cost: "{1}{R}",
        printed_text: "Deux.",
      }),
    ],
  };
  expect(await readCardDetails(card, 0, site({ shown: [giant] }).options)).toMatchObject({
    name: "Géant",
    stats: "4/3",
    rules: "Vigilance\nPiétinement {1}{R} — Éphémère : aventure\nDeux.",
  });
});

test("69 : un tirage français aux lignes décalées est écarté", async () => {
  const shifted = { ...FRENCH, printed_type_line: "Engagez ceci.", printed_text: "Un peintre" };
  const details = await readCardDetails(card, 0, site({ french: [shifted, FRENCH] }).options);
  expect(details).toMatchObject({ typeText: "Artefact", rules: FRENCH.printed_text });
});

test("72 : une saga ou une classe s'annonce haute, une autre carte non", async () => {
  const isTall = async (type_line: string) =>
    (await readCardDetails(card, 0, site({ shown: [{ ...ENGLISH, type_line }] }).options))?.isTall;
  expect(await isTall("Enchantment — Saga")).toBe(true);
  expect(await isTall("Enchantment — Class")).toBe(true);
  expect(await isTall("Creature — Human")).toBe(false);
  expect(await isTall("Enchantment Creature — Saga Dragon")).toBe(true);
});

test("78 : la rareté suit la carte, et les éditions spéciales prennent l'or", async () => {
  const rarity = async (shown: object) =>
    (await readCardDetails(card, 0, site({ shown: [{ ...FRENCH, ...shown }] }).options))?.rarity;
  expect(await rarity({ rarity: "mythic" })).toBe("mythic");
  expect(await rarity({ rarity: "special" })).toBe("rare");
  expect(await rarity({})).toBe("common");
});

test("69 : ni repères de mise en page, ni rappel anglais sur un terrain de base", async () => {
  const rules = async (shown: object) =>
    (await readCardDetails(card, 0, site({ shown: [shown] }).options))?.rules;
  expect(await rules({ ...FRENCH, printed_text: "Un.\n//Level_2//\nDeux.\n//" })).toBe(
    "Un.\nDeux.\n",
  );
  expect(await rules({ ...FRENCH, printed_text: "Choisissez deux -\n* Un -1/-1.\n* Deux." })).toBe(
    "Choisissez deux —\n• Un -1/-1.\n• Deux.",
  );
  const { options } = site({ shown: [{ ...FRENCH, flavor_text: "À bord du <i>Bounty</i>." }] });
  expect((await readCardDetails(card, 0, options))?.flavor).toBe("À bord du *Bounty*.");
  const quote = site({ shown: [{ ...FRENCH, flavor_text: "« Non. »\n-Atraxa" }] });
  expect((await readCardDetails(card, 0, quote.options))?.flavor).toBe("« Non. »\n—Atraxa");
  expect(await rules({ ...ENGLISH, type_line: "Basic Land — Forest" })).toBe("");
});

test("69 : un scan français provisoire laisse l'illustration au même numéro anglais, s'il est net", async () => {
  const blurry = {
    ...FRENCH,
    set: "afr",
    collector_number: "131",
    image_status: "lowres",
    image_uris: { art_crop: "https://cards.scryfall.io/art_crop/flou.jpg" },
  };
  const art = async (image_status: string) => {
    const { asked, options } = site();
    let calls = 0;
    const fetch = (async (url: string) => {
      const response = await options.fetch(url);
      if (!url.includes("/collection")) return response;
      calls += 1;
      return Response.json({ data: [calls === 1 ? blurry : { ...ENGLISH, image_status }] });
    }) as typeof globalThis.fetch;
    await readCardDetails(card, 0, { ...options, fetch });
    return asked.filter((url) => url.includes("art_crop"));
  };
  expect(await art("highres_scan")).toEqual([ENGLISH.image_uris.art_crop]);
  expect(await art("lowres")).toEqual([blurry.image_uris.art_crop]);
});

test("110 : chaque face connaît son indicateur, et rappelle l'autre", async () => {
  const face = (part: object) => ({ image_uris: ENGLISH.image_uris, ...part });
  const twoSided = (layout: string, back: object, extra: object = {}) => ({
    layout,
    frame: "2015",
    security_stamp: "oval",
    card_faces: [
      face({ name: "Siege", mana_cost: "{3}{G}", type_line: "Battle — Siege" }),
      face({ mana_cost: "", ...back }),
    ],
    ...extra,
  });
  const read = async (shown: object, index: number) =>
    readCardDetails(card, index, site({ shown: [{ ...shown, lang: "en" }] }).options);
  const beast = { name: "Beast", type_line: "Creature", power: "4", toughness: "4" };
  const turned = twoSided("transform", { ...beast, color_indicator: ["G"] });
  expect(await read(turned, 0)).toMatchObject({
    side: { mark: "triangle", otherFace: "4/4", hasSymbol: true, hasStamp: true },
    colorDot: "",
  });
  expect(await read(turned, 1)).toMatchObject({
    side: { mark: "back", otherFace: "", hasSymbol: false, hasStamp: false },
    colorDot: "G",
  });
  const night = twoSided("transform", beast, { frame_effects: ["sunmoondfc"] });
  expect((await read(night, 0))?.side?.mark).toBe("sun");
  expect((await read(night, 1))?.side).toMatchObject({ mark: "moon", hasSymbol: true });
  const field = { name: "Field", type_line: "Land", oracle_text: "Enters tapped.\n{T}: Add {G}." };
  expect((await read(twoSided("modal_dfc", field), 0))?.side).toMatchObject({
    mark: "modalFront",
    otherFace: "Land {T}: Add {G}.",
  });
  expect((await read(twoSided("modal_dfc", field), 1))?.side).toMatchObject({
    mark: "modalBack",
    otherFace: "Siege {3}{G}",
  });
  expect((await read(ENGLISH, 0))?.side).toBeNull();
});
