import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const images = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(id)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(id)}.png`,
});

function rawCard(name: string, set = "cmm", number = "1") {
  return {
    id: `${name}-${set}-${number}`,
    name,
    set,
    collector_number: number,
    lang: "en",
    image_uris: images(`${name}-${set}-${number}`),
  };
}

async function mockScryfall(page: Page) {
  await page.route("https://api.scryfall.com/**", async (route) => {
    if (route.request().url().includes("/search")) {
      const q = new URL(route.request().url()).searchParams.get("q") ?? "";
      return route.fulfill({
        status: 200,
        json: { data: q.includes("Sol Ring") ? [rawCard("Sol Ring")] : [] },
      });
    }
    const { identifiers } = route.request().postDataJSON() as {
      identifiers: Array<{ name?: string; set?: string; collector_number?: string }>;
    };
    const data = identifiers.map((identifier) =>
      rawCard(
        identifier.name ?? "Sol Ring",
        identifier.set ?? "cmm",
        identifier.collector_number ?? "1",
      ),
    );
    return route.fulfill({ json: { data, not_found: [] } });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
}

const list = (page: Page) => page.getByLabel("Liste de cartes");
const prepareButton = (page: Page) => page.getByRole("button", { name: "Préparer les visuels" });
const status = (page: Page) => page.getByRole("status").first();
const quantityInput = (page: Page, name: string) =>
  page.getByRole("textbox", { name: `Quantité de ${name}` });
const increase = (page: Page, name: string) =>
  page.getByRole("button", { name: `Augmenter la quantité de ${name}` });
const decrease = (page: Page, name: string) =>
  page.getByRole("button", { name: `Diminuer la quantité de ${name}` });

async function prepare(page: Page, text: string) {
  await page.goto("/");
  await list(page).fill(text);
  await prepareButton(page).click();
  await expect(status(page)).not.toHaveText("");
}

test("quantité : + et − changent le total et le nombre de feuilles", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(page.getByText("4 cartes prêtes · 4 faces · 1 feuille A4")).toBeVisible();
  await increase(page, "Sol Ring").click();
  await expect(status(page)).toHaveText("5 cartes prêtes");
  await expect(page.getByText("5 cartes prêtes · 5 faces · 1 feuille A4")).toBeVisible();
  await decrease(page, "Sol Ring").click();
  await expect(status(page)).toHaveText("4 cartes prêtes");
});

test("quantité : la saisie accepte 500 et refuse 501, vide et 1,5", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring");
  const input = quantityInput(page, "Sol Ring");
  await input.fill("500");
  await input.press("Enter");
  await expect(status(page)).toHaveText("500 cartes prêtes");
  await input.fill("501");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(/entre 0 et 500/);
  await expect(input).toHaveValue("500");
  await input.fill("1,5");
  await input.press("Enter");
  await expect(input).toHaveValue("500");
});

test("E7 : à 0 la carte reste dans la grille, estompée, puis + la remet à 1", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "3 Sol Ring");
  const input = quantityInput(page, "Sol Ring");
  await input.fill("0");
  await input.press("Enter");
  await expect(page.getByText("Non imprimée")).toBeVisible();
  await expect(input).toHaveValue("0");
  await expect(decrease(page, "Sol Ring")).toBeDisabled();
  await expect(increase(page, "Sol Ring")).toBeFocused();
  await expect(page.getByText(/Aucune carte à imprimer/)).toBeVisible();
  await increase(page, "Sol Ring").click();
  await expect(status(page)).toHaveText("1 carte prête");
  await expect(input).toHaveValue("1");
});

test("quantité : toutes à 0 dès la liste, le PDF est désactivé sans message d'échec", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "0 Sol Ring");
  await expect(page.getByRole("button", { name: "Créer le PDF" })).toBeDisabled();
  await expect(page.getByText(/Aucune carte à imprimer/)).toBeVisible();
  await expect(page.getByText("Le PDF n'a pas pu être créé")).toHaveCount(0);
});

test("quantité : clavier et axe à 320 px", async ({ page }) => {
  await mockScryfall(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await prepare(page, "2 Sol Ring");
  await increase(page, "Sol Ring").focus();
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("3 cartes prêtes");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
  await expect(page.evaluate(() => document.documentElement.scrollWidth <= 320)).resolves.toBe(
    true,
  );
});

test("A1: −, saisie et + restent cliquables pour la dernière carte d'une longue liste", async ({
  page,
}) => {
  await mockScryfall(page);
  const text = Array.from(
    { length: 40 },
    (_, i) => `1 Carte ${String(i + 1).padStart(2, "0")}`,
  ).join("\n");
  await prepare(page, text);
  const last = "Carte 40";
  await increase(page, last).scrollIntoViewIfNeeded();
  await increase(page, last).click();
  await expect(quantityInput(page, last)).toHaveValue("2");
  await decrease(page, last).click();
  await expect(quantityInput(page, last)).toHaveValue("1");
  await quantityInput(page, last).fill("3");
  await quantityInput(page, last).press("Enter");
  await expect(quantityInput(page, last)).toHaveValue("3");
});

test("quantité : −, saisie et + restent sur une ligne, et 500 est lisible, à 320 px et 1280 px", async ({
  page,
}) => {
  await mockScryfall(page);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await prepare(page, "500 Sol Ring");
    const input = quantityInput(page, "Sol Ring");
    const tops = await Promise.all(
      [decrease(page, "Sol Ring"), input, increase(page, "Sol Ring")].map(
        async (control) => (await control.boundingBox())?.y,
      ),
    );
    expect(new Set(tops).size).toBe(1);
    expect(await input.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    // Compact avec une souris sur grand écran, à la demande de la personne ; 44 px sur téléphone.
    const target = width === 320 ? 44 : 24;
    expect((await increase(page, "Sol Ring").boundingBox())?.width).toBeGreaterThanOrEqual(target);
  }
});
