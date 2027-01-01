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
  expect(alone).toMatchObject({ name: "Anneau solaire", typeText: "Artifact" });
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
