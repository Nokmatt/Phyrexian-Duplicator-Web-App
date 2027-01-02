import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { keepUnfolded } from "./editor.ts";

const SOL = { id: "sol-en", oracle_id: "oracle-sol", name: "Sol Ring", set: "cmm", lang: "en" };
const uris = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${id}.jpg`,
  png: `https://cards.scryfall.io/png/${id}.png`,
  art_crop: `https://cards.scryfall.io/art_crop/${id}.jpg`,
});
const ENGLISH = {
  ...SOL,
  collector_number: "1",
  type_line: "Artifact",
  mana_cost: "{1}",
  oracle_text: "{T}: Add {C}{C}.",
  artist: "Mike Bierek",
  image_uris: uris("sol-en"),
};
const OTHER = { ...ENGLISH, id: "sol-ltc", set: "ltc", image_uris: uris("sol-ltc") };
const FRENCH = {
  ...ENGLISH,
  id: "sol-fr",
  lang: "fr",
  image_status: "placeholder",
  printed_name: "Anneau solaire",
  printed_type_line: "Artefact",
  printed_text: "{T} : Ajoutez {C}{C}.",
};
const DOUBLE = {
  id: "loup-en",
  oracle_id: "oracle-loup",
  name: "Man // Wolf",
  set: "isd",
  lang: "en",
  collector_number: "5",
  type_line: "Creature // Creature",
  card_faces: [
    { name: "Man", mana_cost: "{1}{R}", type_line: "Creature", image_uris: uris("man") },
    {
      name: "Wolf",
      mana_cost: "",
      type_line: "Creature — Werewolf",
      oracle_text: "Trample",
      power: "3",
      toughness: "3",
      artist: "Essai",
      image_uris: uris("wolf"),
    },
  ],
};
const TOKEN = {
  ...ENGLISH,
  id: "jeton-en",
  oracle_id: "oracle-jeton",
  name: "Treasure",
  set: "tznr",
  layout: "token",
  type_line: "Token Artifact — Treasure",
  mana_cost: "",
  oracle_text: "{T}, Sacrifice this token: Add one mana of any color.",
};

const set = (code: string, name: string, released_at: string) => ({
  code,
  name,
  released_at,
  set_type: "expansion",
  digital: false,
  card_count: 300,
});
const SETS = [
  set("4ed", "Fourth Edition", "1995-04-01"),
  set("usg", "Urza's Saga", "1998-10-12"),
  set("8ed", "Eighth Edition", "2003-07-28"),
  set("isd", "Innistrad", "2011-09-30"),
];

async function mock(page: Page, { french = true, look = {} } = {}) {
  await keepUnfolded(page);
  // Sans traducteur, le texte anglais reste. Aucun essai ne sort sur un vrai site.
  await page.route("https://api.mymemory.translated.net/**", (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.route("**/aide/**", (route) => route.fulfill({ status: 404, json: {} }));
  await page.route("https://api.scryfall.com/**", (route) => {
    const request = route.request();
    const list = (data: object[]) =>
      data.length > 0
        ? route.fulfill({ json: { data, not_found: [] } })
        : route.fulfill({ status: 404, json: {} });
    if (request.url().endsWith("/sets")) return route.fulfill({ json: { data: SETS } });
    if (request.url().includes("/sets/"))
      return route.fulfill({
        json: { icon_svg_uri: `https://svgs.scryfall.io/sets/${request.url().slice(-3)}.svg` },
      });
    if (request.url().includes("/named")) return route.fulfill({ status: 404, json: {} });
    if (request.url().includes("/search")) {
      const query = decodeURIComponent(request.url());
      if (query.includes("name:"))
        return list(
          /name:(so|anneau)/i.test(query) ? [{ ...FRENCH, image_status: "highres_scan" }] : [],
        );
      if (query.includes("is:token")) return list(query.includes("reasure") ? [TOKEN] : []);
      // Les illustrations se cherchent dans toutes les langues.
      if (
        query.includes("unique=prints") &&
        query.includes("include_extras=true") &&
        !query.includes("lang:")
      )
        return list([ENGLISH, { ...OTHER, id: "sol-art", artist: "Une autre main" }]);
      if (!/lang(:|%3A)en/.test(query))
        return list(french && query.includes("sol") ? [FRENCH] : []);
      return list([{ ...ENGLISH, ...look }, OTHER]);
    }
    const { identifiers } = request.postDataJSON() as { identifiers: Record<string, string>[] };
    return list(
      identifiers.flatMap(({ name = "", id = "" }) =>
        name + id === "jeton-en"
          ? TOKEN
          : /^(Zz|Treasure)/.test(name)
            ? []
            : /^(Man|loup)/.test(name + id)
              ? DOUBLE
              : id === OTHER.id
                ? OTHER
                : { ...ENGLISH, ...look },
      ),
    );
  });
  await page.route("https://svgs.scryfall.io/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="M10 10h20v20H10z"/></svg>',
    }),
  );
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      path: route.request().url().includes("/png/")
        ? "tests/fixtures/card.png"
        : "tests/fixtures/card.jpg",
    }),
  );
}

async function openGallery(page: Page, list: string, name: string) {
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(list);
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await page
    .getByRole("button", { name: `Agrandir ${name}` })
    .first()
    .click();
  return page.getByRole("dialog");
}
const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const source = (page: Page, name: string) =>
  page.getByRole("img", { name, exact: true }).first().getAttribute("src");

test("56 E1+E2 : une carte du deck se refait avec son texte français, puis reprend sa place", async ({
  page,
}) => {
  await mock(page);
  const dialog = await openGallery(page, "2 Sol Ring", "Sol Ring");
  await dialog.getByRole("button", { name: "Refaire" }).click();
  await expect(page.getByText("Tu refais Sol Ring, qui est dans le deck")).toBeVisible();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
  await expect(field(page, "Coût de mana")).toHaveValue("{1}");
  await expect(field(page, "Texte de règles")).toHaveValue("{T} : Ajoutez {C}{C}.");
  await expect(field(page, "Artiste")).toHaveValue("Mike Bierek");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();

  // Un détour par un autre onglet ne perd ni le travail, ni la carte visée.
  await field(page, "Texte d'ambiance").fill("Il brille.");
  await page.getByRole("link", { name: "Vault" }).click();
  await page.getByRole("link", { name: "Incubator" }).click();
  await expect(field(page, "Texte d'ambiance")).toHaveValue("Il brille.");

  await page.getByRole("button", { name: "Remplacer le visuel" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Carte à toi")).toBeVisible();
  // Le rendu fait 600 DPI, mais l'illustration d'essai est minuscule : la pastille le dit.
  await expect(page.getByText("11 DPI")).toBeVisible();
  await expect.poll(() => source(page, "Anneau solaire")).toMatch(/^blob:/);
  await expect(page.getByLabel(/Quantité/).first()).toHaveValue("2");

  // La carte finie ne revient pas comme un brouillon, et elle est dans « Tes cartes ».
  await page.getByRole("link", { name: "Incubator" }).click();
  await expect(page.getByRole("heading", { name: "Anneau solaire" })).toBeVisible();
  await expect(field(page, "Nom")).toHaveValue("");
  await page.getByRole("link", { name: "Duplicator", exact: true }).click();

  // La carte garde ses éditions : on peut revenir au visuel d'origine.
  await page.getByRole("button", { name: "Agrandir Anneau solaire" }).click();
  const own = dialog.getByRole("radio", { name: "Carte à toi : Anneau solaire" });
  await expect(own).toBeChecked();
  await dialog.getByRole("radio", { name: /CMM 1/ }).check();
  await expect(own).not.toBeChecked();
  await page.keyboard.press("Escape");
  await expect.poll(() => source(page, "Sol Ring")).toContain("sol-en");

  // 88 : même après un rechargement, le visuel refait reste proposé parmi ceux de sa carte.
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Agrandir Sol Ring" }).click();
  await own.check();
  await page.keyboard.press("Escape");
  await expect.poll(() => source(page, "Anneau solaire")).toMatch(/^blob:/);
});

test("56 E3 : sans texte français imprimé, l'écran le dit et garde l'anglais", async ({ page }) => {
  await mock(page, { french: false });
  const dialog = await openGallery(page, "1 Sol Ring", "Sol Ring");
  await dialog.getByRole("button", { name: "Refaire" }).click();
  await expect(page.getByText("Aucun texte français imprimé trouvé")).toBeVisible();
  await expect(field(page, "Texte de règles")).toHaveValue("{T}: Add {C}{C}.");
  await page.getByRole("button", { name: "Créer une autre carte" }).click();
  await expect(page.getByLabel("Quantité", { exact: true })).toBeVisible();
});

test("56 E4 : refaire un seul exemplaire ne change pas les autres", async ({ page }) => {
  await mock(page);
  const dialog = await openGallery(page, "2 Sol Ring", "Sol Ring");
  await dialog.getByRole("radio", { name: "Exemplaire 2", exact: true }).check();
  await dialog.getByRole("button", { name: "Refaire" }).click();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
  await page.getByRole("button", { name: "Remplacer le visuel" }).click();
  await expect(page.getByText(/2 visuels/)).toBeVisible();
  await expect.poll(() => source(page, "Sol Ring")).toContain("sol-en");
});

test("56 E5 : le verso se refait seul, le recto garde son visuel", async ({ page }) => {
  await mock(page);
  const dialog = await openGallery(page, "1 Man // Wolf", "Man");
  await dialog.getByRole("button", { name: "Face 2" }).click();
  await dialog.getByRole("button", { name: "Refaire" }).click();
  await expect(field(page, "Force et endurance")).toHaveValue("3/3");
  await expect(field(page, "Nom")).toHaveValue("Wolf");
  await page.getByRole("button", { name: "Remplacer le visuel" }).click();
  await expect.poll(() => source(page, "Wolf")).toMatch(/^blob:/);
  expect(await source(page, "Man")).toContain("/man.jpg");
  await expect(page.getByText("ISD 5 · EN / Carte à toi")).toBeVisible();
  // 88 : ce verso n'est proposé que pour le verso.
  await page.getByRole("button", { name: "Agrandir Man" }).first().click();
  const own = dialog.getByRole("radio", { name: "Carte à toi : Wolf" });
  await expect(own).toBeChecked();
  await dialog.getByRole("button", { name: "Face 1" }).click();
  await expect(own).toHaveCount(0);
});

test("56 E6 : si la liste a changé, le visuel va dans tes cartes et rien d'autre ne bouge", async ({
  page,
}) => {
  await mock(page);
  const dialog = await openGallery(page, "1 Sol Ring", "Sol Ring");
  await dialog.getByRole("button", { name: "Refaire" }).click();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
  await page.getByRole("link", { name: "Duplicator", exact: true }).click();
  await page.getByRole("button", { name: "Supprimer Sol Ring" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await page.getByRole("link", { name: "Incubator" }).click();
  await page.getByRole("button", { name: "Remplacer le visuel" }).click();
  await expect(page.getByText("Cette carte n'est plus à sa place")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Anneau solaire" })).toBeVisible();
});

test("115 E1+E2 : remplacer un seul exemplaire, ou ajouter une carte à part du même nom", async ({
  page,
}) => {
  await mock(page);
  const dialog = await openGallery(page, "2 Sol Ring", "Sol Ring");
  await dialog.getByRole("button", { name: "Refaire" }).click();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
  await page.getByRole("button", { name: "Ajouter une carte personnalisée" }).click();
  await expect(page.getByText("1 × Anneau solaire dans le deck.")).toBeVisible();
  await page.getByRole("link", { name: "Voir le deck" }).click();
  // La carte d'avant garde son visuel et ses exemplaires : la nouvelle a sa propre vignette.
  await expect(page.getByRole("status").first()).toHaveText("3 cartes prêtes");
  await expect.poll(() => source(page, "Sol Ring")).toContain("sol-en");
  await expect.poll(() => source(page, "Anneau solaire")).toMatch(/^blob:/);
  await expect(page.getByLabel("Liste de cartes")).toHaveValue(
    /^2 Sol Ring\n1 Anneau solaire \(PERSO\) /,
  );

  // Partie de son nom, la même carte peut aussi remplacer un exemplaire du deck.
  await page.getByRole("link", { name: "Incubator" }).click();
  await page.getByLabel("Partir d'une carte existante").fill("Sol Ring");
  await page.getByRole("button", { name: "Rechercher", exact: true }).click();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
  await page.getByText("Tous les exemplaires").click();
  await page.getByRole("button", { name: "Remplacer le visuel" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(/2 visuels/)).toBeVisible();
  await expect.poll(() => source(page, "Sol Ring")).toContain("sol-en");
});

test("62 E1+E2 : une carte existante sert de départ sans deck, avec ses deux faces", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/incubator");
  const from = page.getByLabel("Partir d'une carte existante");
  await from.fill("Zzz inconnue");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Aucune carte ne porte ce nom. Vérifie l'orthographe.",
  );

  await from.fill("Sol Ring");
  await from.press("Enter");
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
  await expect(field(page, "Texte de règles")).toHaveValue("{T} : Ajoutez {C}{C}.");
  await expect(page.getByRole("alert")).toHaveCount(0);

  await from.fill("Man // Wolf");
  await from.press("Enter");
  await expect(field(page, "Nom")).toHaveValue("Man");
  await page.getByText("Verso", { exact: true }).click();
  await expect(field(page, "Nom")).toHaveValue("Wolf");
  await expect(field(page, "Force et endurance")).toHaveValue("3/3");
  // Le deck n'a pas bougé : rien ne remplace une de ses cartes.
  await expect(page.getByRole("button", { name: "Ajouter une carte personnalisée" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");

  // Aucune carte ne s'appelle ainsi, mais un jeton oui.
  await from.fill("Treasure");
  await from.press("Enter");
  await expect(field(page, "Ligne de type")).toHaveValue("Artefact-jeton : trésor");
});

test("114 E1 : les cartes se proposent pendant la frappe, et se prennent au clavier ou d'un clic", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/incubator");
  const from = page.getByLabel("Partir d'une carte existante");
  await from.fill("anneau so");
  const option = page.getByRole("option", { name: "Anneau solaire" });
  await expect(option).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(option).toBeHidden();
  await from.fill("anneau s");
  await expect(option).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
});

test("83 E1 : « Texte anglais » reprend la carte en anglais, sans avertissement", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/incubator");
  await page.getByRole("button", { name: "Texte anglais" }).click();
  await page.getByLabel("Partir d'une carte existante").fill("Sol Ring");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(field(page, "Nom")).toHaveValue("Sol Ring");
  await expect(page.getByText(/Aucun texte français/)).toHaveCount(0);
});

test("91 E1+E2 : une édition change le cadre de la carte, ou d'une seule partie, et s'annule", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/incubator");
  await field(page, "Nom").fill("Essai");
  const canvas = page.getByRole("img", { name: /^Aperçu/ });
  const drawn = () => canvas.evaluate((each) => (each as HTMLCanvasElement).toDataURL());
  await page.waitForTimeout(300);
  const recent = await drawn();

  await page.getByRole("button", { name: /^Style de la carte/ }).click();
  await page.getByRole("combobox", { name: "Nom, code ou numéro" }).fill("fourth");
  await page.getByRole("option", { name: /Fourth Edition/ }).click();
  await expect(page.getByRole("button", { name: /^Style de la carte/ })).toContainText(
    "Fourth Edition",
  );
  await expect.poll(drawn).not.toBe(recent);
  const old = await drawn();

  // Le fond du texte seul prend le cadre de 2003.
  await page.getByRole("button", { name: "Fond du texte", exact: true }).click();
  await page.getByRole("button", { name: /^Style de cette partie/ }).click();
  await page.getByRole("option", { name: /Eighth Edition/ }).click();
  await expect.poll(drawn).not.toBe(old);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect.poll(drawn).toBe(old);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect.poll(drawn).toBe(recent);
});

test("92 E1+E2 : une carte prend une illustration officielle, et son texte change de langue", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/incubator");
  await page.getByLabel("Partir d'une carte existante").fill("Sol Ring");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
  await page.getByRole("button", { name: "Texte anglais", exact: true }).click();
  await expect(field(page, "Nom")).toHaveValue("Sol Ring");
  await page.getByRole("button", { name: "Texte français", exact: true }).click();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");

  await page.getByRole("button", { name: "Illustrations officielles" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toContainText("Sol Ring");
  await expect(dialog.getByRole("link", { name: /Art of MTG/ })).toHaveAttribute(
    "href",
    /Sol%20Ring/,
  );
  const more = dialog.locator("details").first();
  await more.locator("summary").click();
  await expect(more.getByRole("link").first()).toHaveAttribute(
    "href",
    /^https:\/\/www\.mtgpics\.com\//,
  );
  await more.locator("input").setInputFiles("tests/fixtures/card.jpg");
  await expect(more.getByRole("button", { name: /Utiliser .*px/ })).toBeVisible();
  await dialog
    .getByRole("button", { name: /Une autre main/ })
    .first()
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(field(page, "Artiste")).toHaveValue("Une autre main");
});

test("93 E1+E2 : l'image d'une carte retrouve son édition, et demande le nom si elle ne le sait pas", async ({
  page,
}) => {
  await mock(page);
  // Deux tirages, deux images : celle qui est donnée est la seconde.
  await page.route("https://cards.scryfall.io/small/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      path: `tests/fixtures/${route.request().url().includes("sol-ltc") ? "card" : "portrait"}.png`,
    }),
  );
  // Le lecteur de texte a ses propres essais : ici, l'image ne porte aucun nom lisible.
  await page.route("**/ocr/**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/incubator");
  const photo = page.locator('input[aria-label="Reconnaître une image"]');
  await photo.setInputFiles({
    name: "Zz_scan.png",
    mimeType: "image/png",
    buffer: readFileSync("tests/fixtures/card.png"),
  });
  await expect(page.getByRole("alert")).toContainText("Je n'ai pas reconnu le nom");
  const art = page.waitForRequest(/art_crop\/sol-ltc/);
  await page.getByLabel("Partir d'une carte existante").fill("Sol Ring");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(field(page, "Nom")).toHaveValue("Anneau solaire");
  await art;
});

test("94 E1 : sans texte français imprimé, une traduction est proposée et signalée", async ({
  page,
}) => {
  await mock(page, { french: false });
  await page.route("https://api.mymemory.translated.net/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        responseStatus: 200,
        responseData: {
          translatedText: (new URL(route.request().url()).searchParams.get("q") ?? "").replace(
            "Add",
            "Ajoutez",
          ),
        },
      },
    }),
  );
  await page.goto("/incubator");
  await page.getByLabel("Partir d'une carte existante").fill("Sol Ring");
  await page.getByRole("button", { name: "Rechercher" }).click();
  // Le navigateur d'essai annonce un traducteur qui ne répond pas : le site prend la suite.
  await expect(page.getByText("voici une traduction proposée, à relire")).toBeVisible({
    timeout: 15_000,
  });
  await expect(field(page, "Texte de règles")).toHaveValue(/Ajoutez \{C\}\{C\}/);
  await expect(field(page, "Ligne de type")).toHaveValue("Artefact");
  await page.getByRole("button", { name: "Texte anglais", exact: true }).click();
  await expect(field(page, "Texte de règles")).toHaveValue("{T}: Add {C}{C}.");
});

test("95 E1+E2 : le symbole d'extension suit la carte d'origine, et se change", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/incubator");
  await field(page, "Nom").fill("Essai");
  const canvas = page.getByRole("img", { name: /^Aperçu/ });
  const drawn = () => canvas.evaluate((each) => (each as HTMLCanvasElement).toDataURL());
  await page.waitForTimeout(300);
  const anvil = await drawn();

  const symbol = (name: string) =>
    page.getByRole("button", { name: `Symbole d'extension ${name}`, exact: true });
  const asked = page.waitForRequest(/svgs\.scryfall\.io/);
  await symbol("Notre enclume").click();
  await page.getByRole("combobox", { name: "Nom, code ou numéro" }).fill("innistrad");
  await page.getByRole("option", { name: /Innistrad/ }).click();
  await asked;
  await expect(symbol("Innistrad")).toBeVisible();
  await expect.poll(drawn).not.toBe(anvil);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect.poll(drawn).toBe(anvil);
});

test("96 E1+E3+E4 : une carte sans bord reprend l'illustration entière, et garde sa couronne", async ({
  page,
}) => {
  const look = {
    frame: "2015",
    border_color: "borderless",
    frame_effects: ["legendary", "inverted"],
    type_line: "Legendary Artifact",
  };
  await mock(page, { french: false, look });
  await page.goto("/incubator");
  const whole = page.waitForRequest(/\/png\/sol-/);
  await page.getByLabel("Partir d'une carte existante").fill("Sol Ring");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await whole;
  const edge = page.getByRole("checkbox", { name: "Sans bord" });
  await expect(edge).toBeChecked();
  const canvas = page.getByRole("img", { name: /^Aperçu/ });
  const drawn = () => canvas.evaluate((each) => (each as HTMLCanvasElement).toDataURL());
  const crown = page.getByRole("checkbox", { name: "Couronne de légende" });
  await expect(crown).toBeChecked();
  const first = await drawn();
  await crown.click();
  await expect.poll(drawn).not.toBe(first);
  const plain = await drawn();
  await edge.click();
  await expect.poll(drawn).not.toBe(plain);
});

test("97 E1+E2+E3 : un jeton, une saga et un terrain de base ont leur vrai dessin", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/incubator");
  await page.getByLabel("Partir d'une carte existante").fill("Treasure");
  await page.getByRole("button", { name: "Rechercher" }).click();
  // Un jeton courant se traduit sans aucun service.
  await expect(field(page, "Nom")).toHaveValue("Trésor");
  await expect(page.getByRole("radio", { name: "Jeton", exact: true })).toBeChecked();

  const canvas = page.getByRole("img", { name: /^Aperçu/ });
  const drawn = () => canvas.evaluate((each) => (each as HTMLCanvasElement).toDataURL());
  // Le même texte, avec et sans chapitre : seul le premier prend les hexagones.
  await page.getByRole("radio", { name: "En colonne" }).check();
  await field(page, "Texte de règles").fill("Piochez une carte.");
  await expect(field(page, "Texte de règles")).toHaveValue("Piochez une carte.");
  await page.waitForTimeout(300);
  const column = await drawn();
  await field(page, "Texte de règles").fill("I — Piochez une carte.");
  await expect.poll(drawn).not.toBe(column);

  await page.getByRole("radio", { name: "Avec cadre" }).check();
  await field(page, "Texte de règles").fill("");
  await field(page, "Ligne de type").fill("Terrain : forêt");
  await page.waitForTimeout(300);
  const land = await drawn();
  await field(page, "Ligne de type").fill("Terrain de base : forêt");
  await page.getByRole("button", { name: "Texte", exact: true }).first().waitFor();
  await expect.poll(drawn).not.toBe(land);
});

test("102 E1+E2+E3 : une carte rebaptisée garde son vrai nom dessous, et dans la bibliothèque", async ({
  page,
}) => {
  await mock(page, { look: { frame: "2015", flavor_name: "L'Anneau des rois" } });
  await page.goto("/incubator");
  await page.getByLabel("Partir d'une carte existante").fill("Sol Ring");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(field(page, "Nom")).toHaveValue("L'Anneau des rois");
  const second = field(page, "Second nom (facultatif)");
  await expect(second).toHaveValue("Anneau solaire");

  // Son bandeau et son texte sont deux calques ; vidé, les deux disparaissent.
  const layer = page.getByRole("button", { name: "Second nom", exact: true });
  const bar = page.getByRole("button", { name: "Contour du second nom", exact: true });
  await expect(layer).toBeVisible();
  await expect(bar).toBeVisible();
  await second.fill("");
  await expect(layer).toHaveCount(0);
  await expect(bar).toHaveCount(0);

  await field(page, "Nom").fill("Mon titre");
  await second.fill("Vrai nom");
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  await expect(page.getByRole("heading", { name: "Vrai nom" })).toBeVisible();
});
