import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

const DELVER = "Delver of Secrets // Insectile Aberration";
const images = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(id)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(id)}.png`,
});

type State = {
  printRequests: number;
  failSecondPage: boolean;
  delaySecondPage: number;
  /** La deuxième page attend cette promesse. */
  secondPage?: Promise<void>;
  /** Faux : seule la lecture de toutes les éditions trouve le français. */
  frenchForDeck: boolean;
};

function rawCard(
  name: string,
  set: string,
  number: string,
  lang = "en",
  opts: { setName?: string; imageStatus?: string; faces?: string[]; typeLine?: string } = {},
) {
  const base = {
    id: `${name}-${set}-${number}-${lang}`,
    name,
    set,
    set_name: opts.setName ?? "Commander Masters",
    collector_number: number,
    lang,
    oracle_id: `oracle-${name}`,
    ...(opts.typeLine ? { type_line: opts.typeLine } : {}),
    image_status: opts.imageStatus ?? "highres_scan",
  };
  if (opts.faces) {
    return {
      ...base,
      card_faces: opts.faces.map((face) => ({ name: face, image_uris: images(face) })),
    };
  }
  return { ...base, image_uris: images(`${name}-${set}-${number}-${lang}`) };
}

const SOL_PAGE_1 = () => [
  rawCard("Sol Ring", "cmm", "1", "en"),
  rawCard("Sol Ring", "cmm", "1", "fr"),
];
const SOL_PAGE_2 = () => [
  rawCard("Sol Ring", "2ed", "1", "en", { setName: "Unlimited Edition", imageStatus: "lowres" }),
  rawCard("Sol Ring", "mh1", "1", "en", { setName: "Modern Horizons", typeLine: "Artifact" }),
];
const DELVER_FACES = ["Delver of Secrets", "Insectile Aberration"];

async function mockScryfall(page: Page) {
  const state: State = {
    printRequests: 0,
    failSecondPage: false,
    delaySecondPage: 0,
    frenchForDeck: true,
  };
  await page.route("https://api.scryfall.com/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/cards/search") && url.includes("unique=prints")) {
      // La lecture de toutes les éditions, à distinguer de la recherche du français pour le deck.
      const isFullRead = /digital|page=2/.test(url);
      if (!isFullRead && !state.frenchForDeck) return route.fulfill({ status: 404, json: {} });
      if (isFullRead) state.printRequests += 1;
      const pageParam = new URL(url).searchParams.get("page");
      if (pageParam === "2") {
        await state.secondPage;
        if (state.delaySecondPage) await new Promise((r) => setTimeout(r, state.delaySecondPage));
        if (state.failSecondPage) return route.fulfill({ status: 503, json: {} });
        if (url.includes("oracle-Delver"))
          return route.fulfill({
            json: {
              data: [
                rawCard(DELVER, "mh1", "123", "en", {
                  setName: "Modern Horizons",
                  faces: DELVER_FACES,
                }),
              ],
              has_more: false,
            },
          });
        return route.fulfill({ json: { data: SOL_PAGE_2(), has_more: false } });
      }
      if (url.includes("oracle-Delver")) {
        return route.fulfill({
          json: {
            data: [
              rawCard(DELVER, "cmm", "396", "en", { faces: DELVER_FACES }),
              rawCard(DELVER, "cmm", "396", "fr", { faces: DELVER_FACES }),
            ],
            has_more: true,
            next_page:
              "https://api.scryfall.com/cards/search?unique=prints&page=2&q=oracleid%3Aoracle-Delver%20unique%3Aprints",
          },
        });
      }
      return route.fulfill({
        json: {
          data: SOL_PAGE_1(),
          has_more: true,
          next_page:
            "https://api.scryfall.com/cards/search?unique=prints&page=2&q=oracleid%3Aoracle-Sol%20Ring%20unique%3Aprints",
        },
      });
    }
    if (url.includes("/cards/search")) return route.fulfill({ status: 404, json: {} });
    const { identifiers } = route.request().postDataJSON() as {
      identifiers: Array<{ name?: string; set?: string; collector_number?: string }>;
    };
    const data = identifiers.flatMap((identifier) => {
      if (identifier.set === "cmm" && identifier.collector_number === "1")
        return [rawCard("Sol Ring", "cmm", "1", "en")];
      if (identifier.set === "cmm" && identifier.collector_number === "396")
        return [rawCard(DELVER, "cmm", "396", "en", { faces: DELVER_FACES })];
      if (!identifier.name) return [];
      if (identifier.name === "Delver of Secrets")
        return [rawCard(DELVER, "cmm", "396", "en", { faces: DELVER_FACES })];
      if (identifier.name === "Sol Ring") return [rawCard("Sol Ring", "cmm", "1", "en")];
      return [];
    });
    return route.fulfill({ json: { data, not_found: [] } });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
  return state;
}

/** Avec l'extension écrite, la recherche des éditions ne change jamais la carte du deck. */
const prepare = (page: Page, text: string) =>
  prepareExactly(
    page,
    text
      .replace(/Sol Ring$/gm, "Sol Ring (CMM) 1")
      .replace(/Delver of Secrets$/gm, "Delver of Secrets (CMM) 396"),
  );

async function prepareExactly(page: Page, text: string) {
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(text);
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("status").first()).toContainText(/carte[s]? prêtes?/);
}

const dialog = (page: Page) => page.getByRole("dialog");
const editionLine = (page: Page) => page.getByRole("listitem").filter({ hasText: "Sol Ring" });

async function openGallery(page: Page, face = "Sol Ring") {
  await page.getByRole("button", { name: `Agrandir ${face}` }).click();
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

test("E1: la galerie montre la grande carte et ses éditions", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d).toHaveAccessibleName("Sol Ring");
  await expect(d.getByRole("button", { name: "Fermer" })).toBeFocused();
  await expect(d.getByText("Commander Masters, CMM 1, français")).toBeVisible();
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  await expect(d.getByRole("radio")).toHaveCount(4);
  await expect(d.getByRole("radio", { name: "Commander Masters, CMM 1, français" })).toBeVisible();
  await expect(d.getByText("Image floue").first()).toBeVisible();
});

test("E4+E2+E3: un clic sur un visuel l'enregistre aussitôt, sans bouton « Appliquer »", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("button", { name: "Appliquer", exact: true })).toHaveCount(0);
  const chosen = d.getByRole("radio", { name: "Modern Horizons, MH1 1, anglais" });
  await chosen.click();
  await expect(chosen).toBeChecked();
  await expect(d.getByText("Modern Horizons, MH1 1, anglais")).toBeVisible();
  // Déjà visible dans le deck, derrière la fenêtre.
  await expect(page.locator("main")).toContainText("MH1 1 · EN");
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(editionLine(page)).toContainText("MH1 1 · EN");
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByRole("status").first()).toContainText(/carte[s]? prêtes?/);
  await expect(editionLine(page)).toContainText("MH1 1 · EN");
});

test("E3: la croix, Échap et un clic à côté ferment sans rien perdre", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const closers: [string, string, () => Promise<void>][] = [
    [
      "Modern Horizons, MH1 1, anglais",
      "MH1 1 · EN",
      async () => dialog(page).getByRole("button", { name: "Fermer" }).click(),
    ],
    ["Unlimited Edition, 2ED 1, anglais", "2ED 1 · EN", async () => page.keyboard.press("Escape")],
    ["Commander Masters, CMM 1, anglais", "CMM 1 · EN", async () => page.mouse.click(5, 5)],
  ];
  for (const [name, edition, close] of closers) {
    const d = await openGallery(page);
    await d.getByRole("radio", { name }).click();
    await close();
    await expect(dialog(page)).toHaveCount(0);
    await expect(editionLine(page)).toContainText(edition);
  }
});

test("« Revenir au visuel d'avant » défait les choix faits dans la fenêtre", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "3 Sol Ring");
  const d = await openGallery(page);
  const undo = d.getByRole("button", { name: "Revenir au visuel d'avant" });
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  await expect(undo).toHaveCount(0);
  await copies(page).getByRole("radio", { name: "Exemplaire 2" }).check();
  await d.getByRole("radio", { name: "Unlimited Edition, 2ED 1, anglais" }).check();
  await d.getByRole("button", { name: "Tous au hasard" }).click();
  await undo.click();
  await expect(undo).toHaveCount(0);
  await expect(d.getByRole("radio", { name: "Commander Masters, CMM 1, français" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(editionLine(page)).toContainText("CMM 1 · FR");
  await expect(editionLine(page)).not.toContainText("visuels");
});

test("E5: partiel puis complet, erreur à la deuxième page, visuels gardés, Réessayer", async ({
  page,
}) => {
  const state = await mockScryfall(page);
  // La préparation du deck lit aussi une deuxième page : l'attente commence après elle.
  await prepare(page, "1 Sol Ring");
  state.failSecondPage = true;
  let release = () => {};
  state.secondPage = new Promise<void>((resolve) => {
    release = resolve;
  });
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("2 visuels, recherche en cours");
  await expect(d.getByRole("progressbar")).toBeVisible();
  release();
  await expect(d.getByRole("alert")).toContainText("échoué");
  await expect(d.getByRole("status")).toHaveText("2 visuels");
  await expect(d.getByRole("progressbar")).toHaveCount(0);
  await expect(d.getByRole("radio")).toHaveCount(2);
  await d.getByRole("radio", { name: "Commander Masters, CMM 1, anglais" }).click();
  state.failSecondPage = false;
  await d.getByRole("button", { name: "Réessayer" }).click();
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  await expect(d.getByRole("radio")).toHaveCount(4);
  // Le choix fait avant la panne est gardé.
  await expect(d.getByRole("radio", { name: "Commander Masters, CMM 1, anglais" })).toBeChecked();
});

test("E9: réouverture sans nouvelle requête", async ({ page }) => {
  const state = await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  state.printRequests = 0;
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  const requests = state.printRequests;
  expect(requests).toBe(2);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  const again = await openGallery(page);
  await expect(again.getByRole("status")).toHaveText("4 visuels");
  expect(state.printRequests).toBe(requests);
});

const delverTile = (page: Page) =>
  page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Agrandir/ }) });
const faceView = (page: Page, name: string) =>
  dialog(page).getByRole("group", { name: "Face affichée" }).getByRole("button", { name });
const MH1_DELVER = "Modern Horizons, MH1 123, anglais";

test("E6 + Faces E1+E4 : les deux faces en grand, et un visuel change les deux", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, `1 ${DELVER}`);
  const d = await openGallery(page, "Insectile Aberration");
  await expect(d).toHaveAccessibleName(DELVER);
  for (const name of DELVER_FACES) await expect(d.getByRole("img", { name })).toBeVisible();
  await faceView(page, "Face 1").click();
  await expect(d).toHaveAccessibleName("Delver of Secrets");
  await expect(d.getByRole("img", { name: "Insectile Aberration" })).toHaveCount(0);
  await faceView(page, "Les deux").click();
  await d.getByRole("radio", { name: MH1_DELVER }).click();
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(delverTile(page)).toContainText("MH1 123 · EN");
  await expect(delverTile(page)).not.toContainText("CMM");
});

test("Faces E4+E5+E7 : une face d'une autre édition, gardée après rechargement", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, `2 ${DELVER}`);
  const d = await openGallery(page, "Insectile Aberration");
  await faceView(page, "Face 2").click();
  await expect(d.getByText("Un visuel choisi ici ne change que cette face.")).toBeVisible();
  await d.getByRole("radio", { name: MH1_DELVER }).click();
  await expect(d.getByRole("radio", { name: MH1_DELVER })).toBeChecked();
  await faceView(page, "Face 1").click();
  await expect(
    d.getByRole("radio", { name: "Commander Masters, CMM 396, français" }),
  ).toBeChecked();
  await faceView(page, "Les deux").click();
  await expect(d.getByRole("radio", { checked: true })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(delverTile(page)).toContainText("CMM 396 · FR / MH1 123 · EN");
  await expect(delverTile(page)).not.toContainText("visuels");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(delverTile(page)).toContainText("CMM 396 · FR / MH1 123 · EN");
});

test("Faces E2+E3+E7 : n'imprimer qu'une face, les comptes suivent", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `6 ${DELVER}`);
  await expect(page.getByText("6 cartes prêtes · 12 faces · 2 feuilles A4")).toBeVisible();
  const d = await openGallery(page, "Delver of Secrets");
  const [first, second] = [1, 2].map((face) =>
    d.getByRole("checkbox", { name: `Imprimer la face ${face}` }),
  );
  if (!first || !second) throw new Error("cases absentes");
  await first.uncheck();
  await expect(second).toBeChecked();
  // Au moins une face s'imprime.
  await expect(second).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByText("6 cartes prêtes · 6 faces · 1 feuille A4")).toBeVisible();
  await expect(page.getByRole("button", { name: "Agrandir Delver of Secrets" })).toHaveCount(0);
  await expect(delverTile(page)).toContainText("Face 2 seule");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(page.getByText("6 cartes prêtes · 6 faces · 1 feuille A4")).toBeVisible();
  await openGallery(page, "Insectile Aberration");
  await faceView(page, "Les deux").click();
  await first.check();
  await page.keyboard.press("Escape");
  await expect(page.getByText("6 cartes prêtes · 12 faces · 2 feuilles A4")).toBeVisible();
});

test("Faces E6 : pour un seul exemplaire, et au hasard sans toucher l'autre face", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, `2 ${DELVER}`);
  const d = await openGallery(page, "Delver of Secrets");
  await expect(d.getByRole("status")).toHaveText("3 visuels");
  await copies(page).getByRole("radio", { name: "Exemplaire 2" }).check();
  await faceView(page, "Face 1").click();
  await d.getByRole("button", { name: "Au hasard", exact: true }).click();
  await faceView(page, "Face 2").click();
  await expect(
    d.getByRole("radio", { name: "Commander Masters, CMM 396, français" }),
  ).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(delverTile(page)).toContainText("CMM 396 · FR · 2 visuels");
});

test("Filtres : deux lignes serrées dans une fenêtre d'ordinateur", async ({ page }) => {
  await mockScryfall(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await prepare(page, `1 ${DELVER}`);
  const d = await openGallery(page, "Delver of Secrets");
  await expect(d.getByRole("status")).toHaveText("3 visuels");
  const middle = async (target: Locator) => {
    const box = await target.boundingBox();
    if (!box) throw new Error("filtre absent");
    return box.y + box.height / 2;
  };
  const [lang, set] = [d.getByLabel("Langue"), d.getByRole("button", { name: /^Extension/ })];
  const pills = ["Pleine illustration", "Foil", "Image nette"].map((name) => d.getByLabel(name));
  expect(Math.abs((await middle(lang)) - (await middle(set)))).toBeLessThan(3);
  const second = await middle(d.getByRole("link", { name: "Chercher sur Scryfall" }));
  for (const pill of pills) expect(Math.abs((await middle(pill)) - second)).toBeLessThan(3);
  expect(second - (await middle(lang))).toBeLessThan(45);
});

test("Faces : à l'ouverture, le texte est juste sous les deux cartes, même en grand", async ({
  page,
}) => {
  await mockScryfall(page);
  const portrait = await readFile("tests/fixtures/portrait.png");
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ body: portrait, contentType: "image/png" }),
  );
  await page.setViewportSize({ width: 680, height: 1100 });
  await prepare(page, `1 ${DELVER}`);
  const d = await openGallery(page, "Delver of Secrets");
  await expect(d.getByRole("status")).toHaveText("3 visuels");
  const gap = async () => {
    const card = await d.getByRole("img", { name: "Delver of Secrets" }).boundingBox();
    const text = await d.getByText("Commander Masters, CMM 396, français · Scryfall").boundingBox();
    if (!card || !text) throw new Error("carte ou texte absent");
    return text.y - card.y - card.height;
  };
  expect(await gap()).toBeGreaterThanOrEqual(0);
  expect(await gap()).toBeLessThan(24);
  await d.getByRole("button", { name: "Agrandir la fenêtre" }).click();
  await expect.poll(gap).toBeLessThan(24);
});

test("Faces E9 : une carte à une face ne montre aucun choix de face", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("group", { name: "Face affichée" })).toHaveCount(0);
  await expect(d.getByRole("checkbox", { name: /Imprimer la face/ })).toHaveCount(0);
});

test("E7: les flèches du clavier choisissent, et Entrée sur « Appliquer et suivante » finit", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await d.getByRole("status").waitFor();
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  const first = d.getByRole("radio").first();
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(d.getByRole("radio", { name: "Commander Masters, CMM 1, anglais" })).toBeChecked();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(editionLine(page)).toContainText("CMM 1 · EN");
});

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 1440, height: 900 },
  { width: 844, height: 390 },
]) {
  test(`E8: pas de dépassement à ${size.width}×${size.height}`, async ({ page }) => {
    await mockScryfall(page);
    await page.setViewportSize(size);
    await prepare(page, "1 Sol Ring");
    const d = await openGallery(page);
    await expect(d.getByRole("status")).toHaveText("4 visuels");
    const box = await d.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size.height);
    const inside = await d.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(inside).toBe(0);
    // Une vignette au moins se voit et se choisit, sans être écrasée ni coupée en largeur.
    await expect(d.getByRole("radio").first()).toBeInViewport({ ratio: 0.5 });
    const thumb = await d.getByRole("radio").first().boundingBox();
    const list = await d.getByRole("radiogroup").boundingBox();
    expect(thumb?.width).toBeGreaterThanOrEqual(72);
    expect(thumb?.height).toBeGreaterThanOrEqual(100);
    expect(list?.height).toBeGreaterThanOrEqual(90);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test("E8: axe sans défaut, galerie ouverte, thème clair et sombre", async ({ page }) => {
  await mockScryfall(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  // « 745 × 1040 px » se lit en entier sous chaque vignette, même sur un téléphone.
  const choice = d.getByRole("radiogroup", { name: "Éditions" }).locator("label").first();
  expect((await choice.boundingBox())?.width).toBeGreaterThanOrEqual(88);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Passer en mode clair" }).click();
  const d2 = await openGallery(page);
  await expect(d2.getByRole("status")).toHaveText("4 visuels");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("chaque édition donne son DPI et sa taille, en jaune avec « ! » sous 200 DPI", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("radio")).toHaveCount(4);
  // L'image d'essai fait 25 × 35 pixels, dans un format qui n'est pas du PNG.
  await expect(d.locator('[role="radiogroup"] [data-level="low"]')).toHaveCount(4);
  await expect(d.getByText("25 × 35 px")).toHaveCount(5);
  await expect(
    d.getByRole("radio", { name: "Modern Horizons, MH1 1, anglais" }),
  ).toHaveAccessibleDescription(/Scryfall · EN.*25 × 35 px.*10 DPI.*Moins de 200 DPI/);
});

test("« Image floue » s'explique au survol, et un clic dessus choisit l'édition", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  const thumb = d.locator("label", { hasText: "Image floue" }).first();
  const label = thumb.getByText("Image floue");
  await expect(label).toHaveAttribute("title", /manque de netteté/);
  await label.click();
  await expect(thumb.getByRole("radio")).toBeChecked();
  await expect(d.getByText("Image floue : le scan fourni par Scryfall")).toBeVisible();
});

const GATHERER_FILE = (letter: string) => `medium/${letter.repeat(64)}.png`;
const gathererEdition = (letter: string, lang: string, oracleName = "Sol Ring") => ({
  id: `g-${letter}`,
  name: oracleName,
  oracleName,
  set: "9ED",
  setName: "Ninth Edition",
  number: letter,
  lang,
  releasedAt: "2005-07-29",
  faces: [{ name: oracleName, file: GATHERER_FILE(letter) }],
});

/** L'aide locale : deux pages en français, une en anglais. À poser après `mockScryfall`. */
async function mockHelper(page: Page) {
  const state = {
    answer: "ok" as "ok" | "down" | "absent",
    requests: 0,
    images: 0,
    secondPage: Promise.resolve(),
  };
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      path: "tests/fixtures/card.png",
    }),
  );
  await page.route("https://gatherer-static.wizards.com/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.png" }),
  );
  await page.route(/\/aide\/etat$/, (route) => route.fulfill({ json: { version: 1 } }));
  await page.route(/\/aide\/gatherer\/image\//, (route) => {
    state.images += 1;
    return route.fulfill({ path: "tests/fixtures/card.png" });
  });
  await page.route(/\/aide\/gatherer\/editions\?/, async (route) => {
    state.requests += 1;
    if (state.answer === "absent") return route.fulfill({ status: 404, json: { erreur: "carte" } });
    const params = new URL(route.request().url()).searchParams;
    const number = Number(params.get("page"));
    if (params.get("lang") === "en") {
      if (state.answer === "down")
        return route.fulfill({ status: 502, json: { erreur: "gatherer" } });
      return route.fulfill({
        json: { page: 1, pages: 1, editions: [gathererEdition("c", "en")] },
      });
    }
    if (number === 2) await state.secondPage;
    return route.fulfill({
      json: { page: number, pages: 2, editions: [gathererEdition(number === 1 ? "a" : "b", "fr")] },
    });
  });
  return state;
}

const GATHERER_FRENCH = "Ninth Edition, 9ED a, français";

async function chooseGatherer(page: Page) {
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("7 visuels");
  await d.getByRole("radio", { name: GATHERER_FRENCH }).check();
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(dialog(page)).toHaveCount(0);
}

test("Gatherer E1 : sans l'aide, une seule demande d'état et rien d'autre", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/aide/")) asked.push(pathname);
  });
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring\n1 Delver of Secrets");
  for (const face of ["Sol Ring", "Delver of Secrets"]) {
    const d = await openGallery(page, face);
    await expect(d.getByRole("status")).toHaveText(/^\d visuels$/);
    await expect(d.getByText(/Gatherer/)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
  }
  expect(asked).toEqual(["/aide/etat"]);
});

test("Gatherer E1+E2+E3 : tout le français d'abord, puis tout l'anglais, l'étape s'affiche en direct", async ({
  page,
}) => {
  const scryfall = await mockScryfall(page);
  scryfall.delaySecondPage = 500;
  const helper = await mockHelper(page);
  let release = () => {};
  helper.secondPage = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prepare(page, "1 Sol Ring");
  await expect(
    page.getByText(/^Éditions · carte 1 sur 1 · (Scryfall|Gatherer) · .*Sol Ring$/),
  ).toBeVisible();
  const d = await openGallery(page);
  await expect(d.getByText("Gatherer · français · page 1 sur 2 · Sol Ring")).toBeVisible();
  // Les visuels déjà là restent utilisables pendant la lecture.
  await expect(d.getByRole("progressbar")).toBeVisible();
  await d.getByRole("radio", { name: GATHERER_FRENCH }).check();
  release();
  await expect(d.getByText("Ninth Edition, 9ED a, français · Gatherer")).toBeVisible();
  await expect(d.getByRole("status")).toHaveText("7 visuels");
  await expect(d.getByRole("progressbar")).toHaveCount(0);
  await expect(d.getByRole("radio", { name: GATHERER_FRENCH })).toHaveAccessibleDescription(
    /Gatherer · FR/,
  );
  const order = await d.getByRole("radio").evaluateAll((all) => all.map((r) => r.ariaLabel));
  expect(order).toHaveLength(7);
  // La langue passe avant la source : aucun visuel anglais avant le dernier français.
  const languages = order.map((label) => label?.split(", ").at(-1));
  expect(languages.lastIndexOf("français")).toBeLessThan(languages.indexOf("anglais"));
  expect(order.indexOf("Ninth Edition, 9ED b, français")).toBeLessThan(
    order.indexOf("Ninth Edition, 9ED c, anglais"),
  );
});

test("Gatherer E4 : une panne garde les visuels, Réessayer ne relance que Gatherer", async ({
  page,
}) => {
  const scryfall = await mockScryfall(page);
  const helper = await mockHelper(page);
  helper.answer = "down";
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("alert")).toContainText("Gatherer ne répond pas.");
  await expect(d.getByRole("radio")).toHaveCount(6);
  const before = scryfall.printRequests;
  helper.answer = "ok";
  await d.getByRole("button", { name: "Réessayer" }).click();
  await expect(d.getByRole("status")).toHaveText("7 visuels");
  await expect(d.getByRole("radio")).toHaveCount(7);
  await expect(d.getByRole("alert")).toHaveCount(0);
  expect(scryfall.printRequests).toBe(before);
});

test("Gatherer E4 : une carte absente le dit, sans bouton", async ({ page }) => {
  await mockScryfall(page);
  const helper = await mockHelper(page);
  helper.answer = "absent";
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByText("Gatherer n'a pas cette carte")).toBeVisible();
  await expect(d.getByRole("radio")).toHaveCount(4);
  await expect(d.getByRole("button", { name: "Réessayer" })).toHaveCount(0);
});

test("Gatherer E5 : une panne de Scryfall n'empêche pas Gatherer", async ({ page }) => {
  const scryfall = await mockScryfall(page);
  await mockHelper(page);
  await prepare(page, "1 Sol Ring");
  scryfall.failSecondPage = true;
  const d = await openGallery(page);
  await expect(d.getByRole("alert")).toContainText("échoué");
  await expect(d.getByRole("radio")).toHaveCount(5);
  scryfall.failSecondPage = false;
  await d.getByRole("button", { name: "Réessayer" }).click();
  await expect(d.getByRole("status")).toHaveText("7 visuels");
});

test("Gatherer E6 : une édition se choisit, reste après rechargement et s'imprime", async ({
  page,
}) => {
  await mockScryfall(page);
  const helper = await mockHelper(page);
  await prepare(page, "2 Sol Ring");
  await chooseGatherer(page);
  await expect(editionLine(page)).toContainText("9ED a · FR");
  await expect(editionLine(page)).toContainText("Gatherer");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(editionLine(page)).toContainText("9ED a · FR");
  await expect(page.getByRole("img", { name: "Sol Ring" })).toHaveAttribute(
    "src",
    `https://gatherer-static.wizards.com/Cards/${GATHERER_FILE("a")}`,
  );
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  await waiting;
  expect(helper.images).toBe(1);
});

for (const status of [200, 404]) {
  test(`Gatherer E7 : sans l'aide (page du site en ${status}), le PDF dit quoi faire`, async ({
    page,
  }) => {
    await mockScryfall(page);
    await mockHelper(page);
    await prepare(page, "1 Sol Ring");
    await chooseGatherer(page);
    await page.route(/\/aide\//, (route) =>
      route.fulfill({ status, contentType: "text/html", body: "<h1>accueil</h1>" }),
    );
    await page.reload();
    await expect(editionLine(page)).toContainText("Gatherer");
    await page.getByRole("button", { name: "Créer le PDF" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Ce deck contient des visuels de Gatherer ou de Wizards. Ouvre le site avec son lanceur pour créer le PDF.",
    );
  });
}

test("la fenêtre s'agrandit par le bouton, par le coin et par la barre, et garde sa taille", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  const box = async () => (await d.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const start = await box();

  await d.getByRole("button", { name: "Agrandir la fenêtre" }).click();
  expect((await box()).width).toBeGreaterThan(1400);
  await d.getByRole("button", { name: "Réduire la fenêtre" }).click();
  expect((await box()).width).toBeCloseTo(start.width, 0);

  // Le coin : la fenêtre reste centrée, elle grandit donc des deux côtés.
  // Sa hauteur suit la liste des éditions : on vise le coin là où il est maintenant.
  await expect(d.getByRole("status")).not.toContainText("recherche");
  const now = await box();
  const [right, bottom] = [now.x + now.width, now.y + now.height];
  await page.mouse.move(right - 5, bottom - 5);
  await page.mouse.down();
  await page.mouse.move(right + 95, bottom + 5, { steps: 3 });
  await page.mouse.up();
  await expect(d).toBeVisible();
  expect((await box()).width).toBeCloseTo(start.width + 200, 0);

  // La barre, au clavier : la grande carte gagne de la place.
  const bar = d.getByRole("separator", { name: "Largeur de la grande carte" });
  const before = (await bar.boundingBox())?.x ?? 0;
  await bar.focus();
  await page.keyboard.press("ArrowRight");
  expect((await bar.boundingBox())?.x).toBeCloseTo(before + 32, 0);

  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Agrandir Sol Ring" }).click();
  expect((await box()).width).toBeCloseTo(start.width + 200, 0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(d.getByRole("button", { name: "Agrandir la fenêtre" })).toBeHidden();
  expect((await box()).width).toBeLessThanOrEqual(390);
});

test("Filtres E1+E2+E3+E4 : combiner, aucun résultat, effacer, sans changer le choix", async ({
  page,
}) => {
  await mockScryfall(page);
  await mockHelper(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("7 visuels");
  await d.getByRole("radio", { name: GATHERER_FRENCH }).check();
  await d.getByLabel("Langue").selectOption("en");
  await expect(d.getByRole("status")).toHaveText("4 visuels sur 7");
  await expect(d.getByText("Ninth Edition, 9ED a, français · Gatherer")).toBeVisible();
  await d.getByLabel("Source").selectOption("scryfall");
  await d.getByLabel("Image nette").check();
  await expect(d.getByRole("status")).toHaveText("2 visuels sur 7");
  await expect(d.getByText("Filtres (3)")).toBeVisible();
  await d.getByRole("button", { name: "Extension Toutes" }).click();
  await d.getByRole("combobox", { name: "Nom, code ou numéro" }).fill("ninth");
  await page.keyboard.press("Enter");
  await expect(d.getByText("Aucun visuel ne correspond aux filtres.")).toBeVisible();
  await expect(d.getByRole("radio")).toHaveCount(0);
  await d.getByRole("button", { name: "Effacer les filtres" }).click();
  await expect(d.getByRole("status")).toHaveText("7 visuels");
  await expect(d.getByRole("radio", { name: GATHERER_FRENCH })).toBeChecked();
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(editionLine(page)).toContainText("9ED a · FR");
});

for (const size of [
  { width: 320, height: 568 },
  { width: 1440, height: 900 },
])
  test(`Extensions : liste déroulante avec recherche, à la souris et au clavier, à ${size.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await mockScryfall(page);
    await prepare(page, "1 Sol Ring");
    const d = await openGallery(page);
    await expect(d.getByRole("status")).toHaveText("4 visuels");
    const filters = d.getByText("Filtres", { exact: true });
    if (size.width < 660) await filters.click();
    const opener = d.getByRole("button", { name: /^Extension/ });
    const field = d.getByRole("combobox", { name: "Nom, code ou numéro" });
    const options = d.getByRole("listbox").getByRole("option");
    await opener.click();
    await expect(field).toBeFocused();
    await expect(options.first()).toHaveText("Toutes");
    const all = await options.count();
    expect(all).toBeGreaterThan(3);
    const panel = await field.locator("..").boundingBox();
    expect(panel?.x).toBeGreaterThanOrEqual(0);
    expect((panel?.x ?? 0) + (panel?.width ?? 0)).toBeLessThanOrEqual(size.width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    // La liste se réduit à chaque lettre : code, nom partiel, puis rien.
    await field.fill("2E");
    await expect(options).toHaveText([/Unlimited Edition/]);
    await field.fill("horizons");
    await expect(options).toHaveText([/Modern Horizons/]);
    await field.fill("introuvable");
    await expect(options).toHaveCount(0);
    await expect(d.getByText("Aucune extension ne correspond.")).toBeVisible();

    // Échap ferme la liste, pas la fenêtre, et ne change rien.
    await page.keyboard.press("Escape");
    await expect(field).toHaveCount(0);
    await expect(d).toBeVisible();
    await expect(opener).toBeFocused();
    await expect(d.getByRole("status")).toHaveText("4 visuels");

    await page.keyboard.press("Enter");
    await field.fill("mh1");
    await page.keyboard.press("Enter");
    await expect(opener).toHaveAccessibleName("Extension Modern Horizons");
    await expect(d.getByRole("status")).toHaveText("1 visuel sur 4");
    await opener.click();
    await options.first().click();
    await expect(d.getByRole("status")).toHaveText("4 visuels");
  });

test("Filtres E5+E6 : Ctrl + Entrée applique, ouvre la suivante avec les mêmes filtres, puis ferme", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring\n1 Delver of Secrets");
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  await d.getByLabel("Langue").selectOption("fr");
  await expect(d.getByRole("status")).toHaveText("1 visuel sur 4");
  await d.getByRole("radio", { name: "Commander Masters, CMM 1, français" }).check();
  await page.keyboard.press("Control+Enter");
  await expect(d.getByRole("heading", { name: "Delver of Secrets" })).toBeVisible();
  await expect(editionLine(page)).toContainText("CMM 1 · FR");
  await expect(d.getByRole("status")).toHaveText("1 visuel sur 3");
  await expect(d.getByLabel("Langue")).toHaveValue("fr");
  await d.getByRole("radio").check();
  await page.keyboard.press("Control+Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Delver of Secrets" })).toContainText(
    "CMM 396 · FR",
  );
});

test("Filtres E6 : « Appliquer et suivante » passe aussi une carte sans la changer", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring\n1 Delver of Secrets");
  const d = await openGallery(page);
  await d.getByRole("button", { name: "Appliquer et suivante" }).click();
  await expect(d.getByRole("heading", { name: "Delver of Secrets" })).toBeVisible();
  await expect(editionLine(page)).toContainText("CMM 1 · EN");
  await d.getByRole("button", { name: "Appliquer et suivante" }).click();
  await expect(dialog(page)).toHaveCount(0);
});

test("88 : la flèche revient à la carte d'avant, et n'existe pas sur la première", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring\n1 Delver of Secrets");
  const d = await openGallery(page);
  const previous = d.getByRole("button", { name: "Carte précédente" });
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  await expect(previous).toHaveCount(0);
  await d.getByRole("button", { name: "Appliquer et suivante" }).click();
  await expect(d.getByRole("heading", { name: "Delver of Secrets" })).toBeVisible();
  await previous.click();
  await expect(d.getByRole("heading", { name: "Sol Ring" })).toBeVisible();
  await expect(previous).toHaveCount(0);
});

test("Filtres E7 : le lien vers Scryfall s'ouvre à part, et le bloc est fermé sur téléphone", async ({
  page,
}) => {
  await mockScryfall(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  const link = d.getByRole("link", { name: "Chercher sur Scryfall" });
  await expect(link).toBeHidden();
  await d.getByText("Filtres", { exact: true }).click();
  await expect(link).toHaveAttribute("href", "https://scryfall.com/search?q=%22Sol%20Ring%22");
  await expect(link).toHaveAttribute("target", "_blank");
  // Filtres ouverts, les visuels restent à portée de défilement. Le dernier est connu une fois tout lu.
  await expect(d.getByRole("status")).not.toContainText("recherche");
  // La vignette entière : Safari ne mesure pas ce qu'elle contient tant qu'elle est hors de l'écran.
  const last = d.locator("label", { has: page.getByRole("radio") }).last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

const editions = (page: Page) =>
  page.getByRole("progressbar", { name: "Recherche de toutes les éditions…" });

test("Deck E1+E3+E7 : la préparation lit les deux sources, la galerie s'ouvre complète sans requête", async ({
  page,
}) => {
  const scryfall = await mockScryfall(page);
  scryfall.frenchForDeck = false;
  const helper = await mockHelper(page);
  await prepare(page, "1 Sol Ring\n1 Sol Ring\n1 Delver of Secrets");
  await expect(editions(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Créer le PDF" })).toBeEnabled();
  await expect(editions(page)).toHaveCount(0, { timeout: 15_000 });
  // Deux pages pour chacune des deux cartes : le doublon n'est pas relu.
  expect(scryfall.printRequests).toBe(4);
  const read = helper.requests;
  await page.getByRole("button", { name: "Agrandir Sol Ring" }).first().click();
  await expect(dialog(page).getByRole("status")).toHaveText("7 visuels");
  await expect(dialog(page).getByRole("progressbar")).toHaveCount(0);
  expect([scryfall.printRequests, helper.requests]).toEqual([4, read]);
});

test("Deck E5+E6 : le français remplace l'anglais, sauf une extension écrite ou un choix de la personne", async ({
  page,
}) => {
  const scryfall = await mockScryfall(page);
  scryfall.frenchForDeck = false;
  await mockHelper(page);
  await prepareExactly(page, "1 Sol Ring\n1 Sol Ring (CMM) 1");
  const lines = page.getByRole("listitem").filter({ hasText: "Sol Ring" });
  await expect(editions(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(lines.nth(0)).toContainText("9ED a · FR");
  await expect(lines.nth(1)).toContainText("CMM 1 · EN");

  // Un choix fait pendant la recherche est gardé.
  let release = () => {};
  const helper = await mockHelper(page);
  helper.secondPage = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prepareExactly(page, "1 Sol Ring");
  const d = await openGallery(page);
  await d.getByRole("radio", { name: "Unlimited Edition, 2ED 1, anglais" }).check();
  await d.getByRole("button", { name: "Fermer" }).click();
  release();
  await expect(editions(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(editionLine(page)).toContainText("2ED 1 · EN");
});

test("Types E8 : la recherche des éditions complète les types inconnus, même sous une image de Gatherer", async ({
  page,
}) => {
  const scryfall = await mockScryfall(page);
  scryfall.frenchForDeck = false;
  await mockHelper(page);
  await prepareExactly(page, "1 Sol Ring\n1 Sol Ring (CMM) 1");
  await expect(editions(page)).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("button", { name: "Artefacts 2" }).click();
  await expect(page.getByText("9ED a · FR")).toBeVisible();
  await expect(page.getByText("CMM 1 · EN")).toBeVisible();
});

test("Deck E5 : une carte inconnue de Scryfall prend l'édition de Gatherer", async ({ page }) => {
  await mockScryfall(page);
  await mockHelper(page);
  await page.route(/\/aide\/gatherer\/editions\?/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const editions = params.get("lang") === "fr" ? [gathererEdition("d", "fr", "Carte Rare")] : [];
    return params.get("nom") === "Carte Rare"
      ? route.fulfill({ json: { page: 1, pages: 1, editions } })
      : route.fulfill({ status: 404, json: { erreur: "carte" } });
  });
  await page.route(/api\.scryfall\.com.*unique=prints/, (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await prepareExactly(page, "1 Sol Ring\n1 Carte Rare");
  await expect(page.getByRole("img", { name: "Carte Rare" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("listitem").filter({ hasText: "Carte Rare" })).toHaveCount(1);
  await expect(page.getByText("9ED d · FR")).toBeVisible();
});

test("Deck E8+E11 : les cartes incomplètes se relancent, l'aide absente se dit", async ({
  page,
}) => {
  const scryfall = await mockScryfall(page);
  const helper = await mockHelper(page);
  helper.answer = "down";
  await prepare(page, "1 Sol Ring\n1 Delver of Secrets");
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("cartes incomplètes chez Gatherer.", { timeout: 15_000 });
  const before = scryfall.printRequests;
  helper.answer = "ok";
  await alert.getByRole("button", { name: "Réessayer" }).click();
  await expect(alert).toHaveCount(0);
  await expect(editions(page)).toHaveCount(0);
  expect(scryfall.printRequests).toBe(before);

  await page.route(/\/aide\/etat$/, (route) => route.fulfill({ status: 404 }));
  await prepare(page, "1 Sol Ring");
  await expect(page.getByText("Gatherer n'est pas disponible ici", { exact: false })).toBeVisible();
});

const TREASURE = "3c549374-6c37-42e0-8d88-a8555d46732d";

async function mockTreasure(page: Page) {
  await page.route("https://media.wizards.com/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.png" }),
  );
  await page.route(/api\.scryfall\.com.*search/, (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    if (!q.includes(TREASURE)) return route.fulfill({ status: 404, json: {} });
    const token = { ...rawCard("Treasure", "tcmm", "9"), oracle_id: TREASURE, layout: "token" };
    return route.fulfill({ json: { data: [token], has_more: false } });
  });
}

test("Jetons E2+E4+E5 : « Trésor » trouve le jeton, prend l'image française de Wizards et s'imprime", async ({
  page,
}) => {
  await mockScryfall(page);
  const helper = await mockHelper(page);
  helper.answer = "absent";
  await mockTreasure(page);
  const printed: string[] = [];
  await page.route(/\/aide\/wizards\/image\//, (route) => {
    printed.push(new URL(route.request().url()).pathname);
    return route.fulfill({ path: "tests/fixtures/card.png" });
  });
  await prepareExactly(page, "Tokens\n3 Trésor");
  const line = page.getByRole("listitem").filter({ hasText: "Treasure" });
  await expect(line).toContainText("Wizards");
  await expect(line).toContainText("FR");
  const d = await openGallery(page, "Treasure");
  const thumbs = d.getByRole("radiogroup", { name: "Éditions" }).getByRole("radio");
  await expect(thumbs.first()).toHaveAccessibleName(/français$/);
  await d.getByLabel("Source").selectOption("wizards");
  await expect(d.getByRole("status")).toHaveText(/^\d+ visuels sur \d+$/);
  await page.keyboard.press("Escape");
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  await waiting;
  expect(printed).toHaveLength(1);
  expect(printed[0]).toMatch(/^\/aide\/wizards\/image\/\d{4}\/.*fr_[0-9a-f]{10}\.png$/);
});

test("Jetons E6 : sans l'aide, l'image de Wizards s'affiche et le PDF dit quoi faire", async ({
  page,
}) => {
  await mockScryfall(page);
  await mockTreasure(page);
  await prepareExactly(page, "Tokens\n1 Trésor");
  await expect(page.getByRole("img", { name: "Treasure" })).toHaveAttribute(
    "src",
    /^https:\/\/media\.wizards\.com\/.*fr_/,
  );
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Ce deck contient des visuels de Gatherer ou de Wizards.",
  );
});

const copies = (page: Page) => dialog(page).getByRole("group", { name: "Appliquer à" });

/** L'image de chaque vignette de la colonne, dans l'ordre des exemplaires. */
const copyImages = (page: Page) =>
  copies(page)
    .locator("img")
    .evaluateAll((images) => images.map((image) => image.getAttribute("src")));

test("Exemplaires : une colonne de vignettes, un visuel par exemplaire, gardé après rechargement", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "3 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  await expect(copies(page).getByRole("radio")).toHaveCount(4);
  await expect(copies(page).getByRole("radio", { name: "Tous les exemplaires" })).toBeChecked();
  await expect(copies(page).locator("img")).toHaveCount(3);
  // Les images d'essai font 10 DPI : le bouton des flous les compte toutes, puis viennent les numéros.
  await expect(copies(page)).toContainText(/TousFlous 31!.*2!.*3!/);
  // La colonne est à gauche de la grande carte.
  const column = await copies(page).boundingBox();
  const large = await d.getByRole("img", { name: "Sol Ring" }).boundingBox();
  expect((column?.x ?? 0) + (column?.width ?? 0)).toBeLessThanOrEqual(large?.x ?? 0);

  // Le choix se voit tout de suite sur la vignette, et passer à un autre exemplaire le garde.
  const [before] = await copyImages(page);
  await copies(page).getByRole("radio", { name: "Exemplaire 2" }).check();
  await d.getByRole("radio", { name: "Unlimited Edition, 2ED 1, anglais" }).check();
  const images = await copyImages(page);
  expect(images[0]).toBe(before);
  expect(images[1]).not.toBe(before);
  expect(images[2]).toBe(before);
  await copies(page).getByRole("radio", { name: "Exemplaire 3" }).check();
  await expect(d.getByRole("radio", { name: "Commander Masters, CMM 1, français" })).toBeChecked();
  await d.getByRole("radio", { name: "Modern Horizons, MH1 1, anglais" }).check();
  await copies(page).getByRole("radio", { name: "Exemplaire 2" }).check();
  await expect(d.getByRole("radio", { name: "Unlimited Edition, 2ED 1, anglais" })).toBeChecked();
  await expect(d.getByText("Unlimited Edition, 2ED 1, anglais")).toBeVisible();

  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(d).toHaveCount(0);
  await expect(editionLine(page)).toContainText("CMM 1 · FR · 3 visuels");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(editionLine(page)).toContainText("CMM 1 · FR · 3 visuels");

  // « Tous » : un visuel choisi remplace les choix particuliers.
  await openGallery(page);
  await d.getByRole("radio", { name: "Commander Masters, CMM 1, français" }).check();
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(d).toHaveCount(0);
  await expect(editionLine(page)).toContainText("CMM 1 · FR");
  await expect(editionLine(page)).not.toContainText("visuels");
});

test("Exemplaires : « Appliquer à tous » donne à toute la carte le visuel montré", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "3 Sol Ring");
  const d = await openGallery(page);
  const applyAll = d.getByRole("button", { name: "Appliquer à tous" });
  await expect(applyAll).toHaveCount(0);
  await copies(page).getByRole("radio", { name: "Exemplaire 2" }).check();
  await expect(applyAll).toBeDisabled();
  await d.getByRole("radio", { name: "Unlimited Edition, 2ED 1, anglais" }).check();
  await applyAll.click();
  await expect(applyAll).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(editionLine(page)).toContainText("2ED 1 · EN");
  await expect(editionLine(page)).not.toContainText("visuels");
});

test("Au hasard : un visuel différent par exemplaire, parmi ceux que les filtres laissent", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  const one = d.getByRole("button", { name: "Au hasard", exact: true });
  const all = d.getByRole("button", { name: "Tous au hasard" });
  await expect(one).toHaveCount(0);
  await all.click();
  expect(new Set(await copyImages(page)).size).toBe(4);

  // Un seul exemplaire : les autres ne bougent pas.
  await copies(page).getByRole("radio", { name: "Exemplaire 3" }).check();
  const before = await copyImages(page);
  await one.click();
  const after = await copyImages(page);
  expect(after.filter((image, index) => image !== before[index]).length).toBeLessThanOrEqual(1);
  expect([after[0], after[1], after[3]]).toEqual([before[0], before[1], before[3]]);

  // Avec un filtre, le tirage reste dans ce qui est affiché.
  await d.getByRole("button", { name: "Extension Toutes" }).click();
  await d.getByRole("option", { name: "Unlimited Edition" }).click();
  await expect(d.getByRole("status")).toHaveText("1 visuel sur 4");
  await all.click();
  expect(new Set(await copyImages(page)).size).toBe(1);
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(editionLine(page)).toContainText("2ED 1 · EN");
});

test("Un seul exemplaire : ni colonne, ni bouton pour tous, mais un tirage au hasard", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  await expect(copies(page)).toHaveCount(0);
  await expect(d.getByRole("button", { name: /tous/i })).toHaveCount(0);
  await d.getByRole("button", { name: "Au hasard", exact: true }).click();
  // Le visuel en place est évité tant qu'il en reste un autre.
  await expect(
    d.getByRole("radio", { name: "Commander Masters, CMM 1, français" }),
  ).not.toBeChecked();
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(d).toHaveCount(0);
  await expect(editionLine(page)).not.toContainText("CMM 1 · FR");
});

test("Exemplaires : Ctrl + Entrée passe à la carte suivante, les choix sont gardés", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "2 Sol Ring\n1 Delver of Secrets");
  const d = await openGallery(page);
  await copies(page).getByRole("radio", { name: "Exemplaire 1" }).check();
  await d.getByRole("radio", { name: "Unlimited Edition, 2ED 1, anglais" }).check();
  await page.keyboard.press("Control+Enter");
  await expect(d).toHaveAccessibleName(DELVER);
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(editionLine(page).first()).toContainText("2ED 1 · EN · 2 visuels");
});

test("Exemplaires : le bouton « Flous » ne montre que les exemplaires flous, et se désactive", async ({
  page,
}) => {
  // Le contraste se mesure sur la couleur finale du bouton, pas pendant son fondu.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockScryfall(page);
  // Le début d'un fichier PNG : 745 × 1040 partout, sauf l'édition 2ED, sous 200 DPI.
  await page.route("https://cards.scryfall.io/png/**", (route) => {
    const body = Buffer.alloc(24);
    body.writeUInt32BE(0x89504e47, 0);
    const isLow = route.request().url().includes("2ed");
    body.writeUInt32BE(isLow ? 300 : 745, 16);
    body.writeUInt32BE(isLow ? 419 : 1040, 20);
    return route.fulfill({ body, contentType: "image/png" });
  });
  await prepare(page, "4 Sol Ring");
  const d = await openGallery(page);
  const blurry = copies(page).getByRole("button", { name: /^Flous/ });
  const copy = (number: number) =>
    copies(page).getByRole("radio", { name: `Exemplaire ${number}`, exact: true });
  await expect(d.getByRole("status")).toHaveText("4 visuels");
  await expect(blurry).toHaveCount(0);

  for (const number of [2, 4]) {
    await copy(number).check();
    await d.getByRole("radio", { name: "Unlimited Edition, 2ED 1, anglais" }).check();
  }
  await copies(page).getByRole("radio", { name: "Tous les exemplaires" }).check();
  await expect(blurry).toHaveText("Flous 2");
  await blurry.click();
  // Les numéros ne changent pas, et rien ne vise un exemplaire caché.
  await expect(copies(page).locator("img")).toHaveCount(2);
  await expect(copy(2)).toBeChecked();
  await expect(copy(4)).toBeVisible();
  await expect(copies(page).getByRole("radio", { name: "Tous les exemplaires" })).toHaveCount(0);
  await expect(d.getByRole("button", { name: "Tous au hasard" })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await blurry.click();
  await expect(copies(page).locator("img")).toHaveCount(4);
  await blurry.click();

  // Remplacé par une image nette, l'exemplaire sort de la vue dès qu'on passe au suivant.
  const sharp = d.getByRole("radio", { name: "Commander Masters, CMM 1, français" });
  await sharp.check();
  await expect(blurry).toHaveText("Flous 1");
  await expect(copy(2)).toBeVisible();
  await copy(4).check();
  await expect(copy(2)).toHaveCount(0);
  // Plus aucun flou : tout revient, et seul l'exemplaire 4 a changé.
  await sharp.check();
  await expect(blurry).toHaveCount(0);
  await expect(copies(page).locator("img")).toHaveCount(4);
  await expect(copy(4)).toBeChecked();
});

for (const width of [320, 1440])
  test(`Exemplaires : 40 vignettes qui défilent, sans débordement ni défaut axe à ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockScryfall(page);
    await prepare(page, "40 Sol Ring");
    const d = await openGallery(page);
    await expect(d.getByRole("status")).toHaveText("4 visuels");
    const overflow = await d.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(d.getByRole("radio", { name: /CMM 1/ }).first()).toBeInViewport();
    expect(
      await copies(page).evaluate((element) => element.scrollHeight > element.clientHeight),
    ).toBe(true);
    expect((await d.boundingBox())?.height).toBeLessThanOrEqual(800);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

test("Ticket 29 : ajouter une carte garde les visuels choisis, même après rechargement", async ({
  page,
}) => {
  const scryfall = await mockScryfall(page);
  await mockHelper(page);
  scryfall.frenchForDeck = false;
  await prepareExactly(page, "2 Sol Ring");
  const d = await openGallery(page);
  await d.getByRole("radio", { name: "Unlimited Edition, 2ED 1, anglais" }).check();
  await d.getByRole("button", { name: "Fermer" }).click();
  await openGallery(page);
  await copies(page).getByRole("radio", { name: "Exemplaire 2" }).check();
  await d.getByRole("radio", { name: "Modern Horizons, MH1 1, anglais" }).check();
  await d.getByRole("button", { name: "Fermer" }).click();
  await expect(editionLine(page)).toContainText("2ED 1 · EN · 2 visuels");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();

  await page.reload();
  await page.getByLabel("Liste de cartes").fill("1 Delver of Secrets\n3 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByText("4 cartes prêtes", { exact: true })).toBeAttached();
  await expect(editions(page)).toHaveCount(0, { timeout: 15_000 });
  // Un visuel français existe chez Gatherer : il ne remplace pas le choix de la personne.
  await expect(editionLine(page)).toContainText("2ED 1 · EN · 2 visuels");
  await expect(page.getByRole("textbox", { name: "Quantité de Sol Ring" })).toHaveValue("3");
});
