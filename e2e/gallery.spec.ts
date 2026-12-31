import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const DELVER = "Delver of Secrets // Insectile Aberration";
const images = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(id)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(id)}.png`,
});

type State = {
  printRequests: number;
  failSecondPage: boolean;
  delaySecondPage: number;
};

function rawCard(
  name: string,
  set: string,
  number: string,
  lang = "en",
  opts: { setName?: string; imageStatus?: string; faces?: string[] } = {},
) {
  const base = {
    id: `${name}-${set}-${number}-${lang}`,
    name,
    set,
    set_name: opts.setName ?? "Commander Masters",
    collector_number: number,
    lang,
    oracle_id: `oracle-${name}`,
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
  rawCard("Sol Ring", "mh1", "1", "en", { setName: "Modern Horizons" }),
];
const DELVER_FACES = ["Delver of Secrets", "Insectile Aberration"];

async function mockScryfall(page: Page) {
  const state: State = { printRequests: 0, failSecondPage: false, delaySecondPage: 0 };
  await page.route("https://api.scryfall.com/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/cards/search") && url.includes("unique=prints")) {
      state.printRequests += 1;
      const pageParam = new URL(url).searchParams.get("page");
      if (pageParam === "2") {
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

async function prepare(page: Page, text: string) {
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

test("E4+E2+E3: édition actuelle choisie, Appliquer inactif puis application persistante", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const d = await openGallery(page);
  await expect(d.getByRole("button", { name: "Appliquer" })).toBeDisabled();
  const chosen = d.getByRole("radio", { name: "Modern Horizons, MH1 1, anglais" });
  await chosen.click();
  await expect(chosen).toBeChecked();
  await expect(d.getByText("Modern Horizons, MH1 1, anglais")).toBeVisible();
  await expect(d.getByRole("button", { name: "Appliquer" })).toBeEnabled();
  await d.getByRole("button", { name: "Appliquer" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(editionLine(page)).toContainText("MH1 1 · EN");
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByRole("status").first()).toContainText(/carte[s]? prêtes?/);
  await expect(editionLine(page)).toContainText("MH1 1 · EN");
});

test("E3: Annuler, croix, Échap et fond ferment sans changer", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const closers: Array<() => Promise<void>> = [
    async () => dialog(page).getByRole("button", { name: "Annuler" }).click(),
    async () => dialog(page).getByRole("button", { name: "Fermer" }).click(),
    async () => page.keyboard.press("Escape"),
    async () => page.mouse.click(5, 5),
  ];
  for (const close of closers) {
    const d = await openGallery(page);
    await d.getByRole("radio", { name: "Modern Horizons, MH1 1, anglais" }).click();
    await close();
    await expect(dialog(page)).toHaveCount(0);
    await expect(editionLine(page)).toContainText("CMM 1 · FR");
  }
});

test("E5: partiel puis complet, erreur à la deuxième page, visuels gardés, Réessayer", async ({
  page,
}) => {
  const state = await mockScryfall(page);
  state.delaySecondPage = 500;
  await prepare(page, "1 Sol Ring");
  state.failSecondPage = true;
  const d = await openGallery(page);
  await expect(d.getByRole("status")).toHaveText("2 visuels, recherche en cours");
  await expect(d.getByRole("progressbar")).toBeVisible();
  await expect(d.getByRole("alert")).toContainText("échoué");
  await expect(d.getByRole("status")).toHaveText("2 visuels");
  await expect(d.getByRole("progressbar")).toHaveCount(0);
  await expect(d.getByRole("radio")).toHaveCount(2);
  await d.getByRole("radio", { name: "Commander Masters, CMM 1, anglais" }).click();
  await expect(d.getByRole("button", { name: "Appliquer" })).toBeEnabled();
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

test("E6: double face, retournement et application pour les deux faces", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `1 ${DELVER}`);
  const d = await openGallery(page, "Insectile Aberration");
  await expect(d).toHaveAccessibleName("Insectile Aberration");
  await d.getByRole("button", { name: "Voir l'autre face" }).click();
  await expect(d).toHaveAccessibleName("Delver of Secrets");
  await d.getByRole("radio", { name: "Modern Horizons, MH1 123, anglais" }).click();
  await d.getByRole("button", { name: "Appliquer" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Delver" })).toContainText(
    "MH1 123 · EN",
  );
});

test("E7: flèches du clavier et Entrée sur Appliquer", async ({ page }) => {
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
