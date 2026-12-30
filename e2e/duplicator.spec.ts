import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const MISSING = "Carte Absente";
const DELVER = "Delver of Secrets // Insectile Aberration";
const images = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(id)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(id)}.png`,
});

function rawCard(name: string) {
  const base = { id: name, name, set: "cmm", collector_number: "1", lang: "en" };
  if (name !== "Delver of Secrets") return { ...base, image_uris: images(name) };
  const faces = DELVER.split(" // ").map((face) => ({ name: face, image_uris: images(face) }));
  return { ...base, name: DELVER, card_faces: faces };
}

/** Simule Scryfall. Les réglages rendus peuvent changer pendant le test. */
async function mockScryfall(page: Page, { status = 200, delay = 0 } = {}) {
  const network = { status, delay, imageRequests: 0 };
  await page.route("https://api.scryfall.com/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, network.delay));
    if (network.status !== 200) return route.fulfill({ status: network.status, json: {} });
    if (route.request().url().includes("/search")) return route.fulfill({ status: 404, json: {} });
    const { identifiers } = route.request().postDataJSON() as { identifiers: { name: string }[] };
    const names = identifiers.map(({ name }) => name);
    return route.fulfill({
      json: {
        data: names.filter((name) => name !== MISSING).map(rawCard),
        not_found: names.filter((name) => name === MISSING).map((name) => ({ name })),
      },
    });
  });
  await page.route("https://cards.scryfall.io/**", (route) => {
    network.imageRequests += 1;
    return route.fulfill({ path: "tests/fixtures/card.jpg" });
  });
  return network;
}

const list = (page: Page) => page.getByLabel("Liste de cartes");
const button = (page: Page) => page.getByRole("button", { name: "Préparer les visuels" });
const status = (page: Page) => page.getByRole("status");

async function prepare(page: Page, text: string) {
  await page.goto("/");
  await list(page).fill(text);
  await button(page).click();
}

test("plan 1, normal : l'image, le nom et la quantité s'affichent", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveText(/Sol Ring\s*Quantité : 4/);
});

test("une carte à deux faces montre ses deux images", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `1 ${DELVER}`);
  await expect(status(page)).toHaveText("1 carte prête");
  await expect(page.getByRole("img", { name: "Delver of Secrets" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Insectile Aberration" })).toBeVisible();
});

for (const width of [320, 390, 768, 1440]) {
  test(`plan 2, limite : pas de défilement horizontal à ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockScryfall(page);
    await prepare(page, `4 Sol Ring\n1 ${DELVER}\n1 ${MISSING}\n0 Island\n12 Forest`);
    await expect(status(page)).toHaveText("17 cartes prêtes");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test("plan 3, erreur : la liste reste et un nouvel essai réussit", async ({ page }) => {
  const network = await mockScryfall(page, { status: 503 });
  await prepare(page, "4 Sol Ring");
  await expect(page.getByRole("alert")).toContainText("Scryfall ne répond pas");
  await expect(list(page)).toHaveValue("4 Sol Ring");

  network.status = 200;
  await button(page).click();
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("plan 4, partiel : cartes absentes et lignes non comprises sont signalées", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, `1 Sol Ring\n2 ${MISSING}\n501 Island`);
  await expect(status(page)).toHaveText("1 carte prête");
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
  await expect(page.getByText(`Ligne 2 : ${MISSING}`)).toBeVisible();
  await expect(page.getByText("Ligne 3 : 501 Island (quantité entre 1 et 500)")).toBeVisible();
});

test("plan 5, volume : attente visible en moins de 200 ms, images différées", async ({ page }) => {
  const network = await mockScryfall(page, { delay: 300 });
  await page.goto("/");
  await list(page).fill(Array.from({ length: 100 }, (_, index) => `1 Card ${index}`).join("\n"));
  const delay = await button(page).evaluate(
    (element) =>
      new Promise<number>((resolve) => {
        const message = document.querySelector('[role="status"]');
        const start = performance.now();
        const check = () => {
          if (message?.textContent?.includes("Recherche")) resolve(performance.now() - start);
          else requestAnimationFrame(check);
        };
        (element as HTMLButtonElement).click();
        requestAnimationFrame(check);
      }),
  );
  console.log(`Message d'attente affiché en ${delay.toFixed(0)} ms`);
  expect(delay).toBeLessThan(200);

  await expect(status(page)).toHaveText("100 cartes prêtes");
  await page.waitForLoadState("networkidle");
  console.log(`Images demandées sans défiler : ${network.imageRequests} sur 100`);
  expect(network.imageRequests).toBeGreaterThan(0);
  expect(network.imageRequests).toBeLessThan(100);
});

test("plan 6, accessibilité : aucun défaut détecté sur l'écran rempli", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `4 Sol Ring\n1 ${MISSING}\n0 Island`);
  await expect(status(page)).toHaveText("4 cartes prêtes");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("tout se fait au clavier, avec un focus visible", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await expect(list(page)).toBeVisible();
  // Le premier arrêt est le lien « Aller au contenu », qui passe l'en-tête.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(list(page)).toBeFocused();
  await page.keyboard.type("2 Sol Ring");
  await page.keyboard.press("Tab");
  await expect(button(page)).toBeFocused();
  await expect(button(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("2 cartes prêtes");
});

test("une liste sans carte affiche une aide, sans appel au réseau", async ({ page }) => {
  await mockScryfall(page, { status: 503 });
  await prepare(page, "");
  await expect(status(page)).toContainText("Aucune carte à préparer");
});
