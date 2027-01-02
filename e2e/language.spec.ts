import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function mockScryfall(page: Page) {
  await page.route("https://api.scryfall.com/**", async (route) => {
    if (route.request().url().includes("/search")) return route.fulfill({ status: 404, json: {} });
    const { identifiers } = route.request().postDataJSON() as { identifiers: { name: string }[] };
    return route.fulfill({
      json: {
        data: identifiers.map(({ name }) => ({
          id: name,
          name,
          set: "cmm",
          collector_number: "1",
          lang: "en",
          image_uris: {
            normal: `https://cards.scryfall.io/normal/${encodeURIComponent(name)}.jpg`,
            png: `https://cards.scryfall.io/png/${encodeURIComponent(name)}.png`,
          },
        })),
        not_found: [],
      },
    });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
}

test("passer en anglais garde la liste, les cartes et le réglage, et met lang=en", async ({
  page,
}) => {
  await mockScryfall(page);
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill("1 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("status")).toHaveText("1 carte prête");
  await page.getByRole("radio", { name: /Personnalisé/ }).check();
  await page.getByRole("button", { name: "Langue" }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByLabel("Card list")).toHaveValue("1 Sol Ring");
  await expect(page.getByRole("status")).toHaveText("1 card ready");
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Custom/ })).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Language" }).click();
  await expect(page.getByRole("button", { name: "Français" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByLabel("Card list")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Language" }).click();
  await page.getByRole("button", { name: "Français" }).click();
  await expect(page.getByLabel("Liste de cartes")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});

test("navigateur en japonais : l'anglais d'office", async ({ browser }) => {
  const context = await browser.newContext({ locale: "ja-JP" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Card list")).toBeVisible();
  await context.close();
});

test("stockage refusé : le changement de langue fonctionne", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get: () => {
        throw new DOMException("refusé", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Langue" }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Card list")).toBeVisible();
});

test("le bouton se atteint au clavier avec Tab et l'anglais passe axe sans défaut", async ({
  page,
}) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Langue" });
  await expect(button).toBeVisible();
  for (let i = 0; i < 10; i += 1) {
    await page.keyboard.press("Tab");
    if (await button.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Français", pressed: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("fichier anglais bloqué au clic : le français reste, un message s'affiche, puis le nouvel essai réussit", async ({
  page,
}) => {
  await page.route(/assets\/en-.*\.js/, (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Langue" }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("alert")).toContainText("La langue n'a pas pu être chargée");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByLabel("Liste de cartes")).toBeVisible();
  await page.unroute(/assets\/en-.*\.js/);
  await page.getByRole("button", { name: "Langue" }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Card list")).toBeVisible();
});

test("fichier français bloqué au démarrage : l'anglais est essayé", async ({ page }) => {
  await page.route(/assets\/fr-.*\.js/, (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Card list")).toBeVisible();
});

test("les deux fichiers bloqués au démarrage : une phrase bilingue s'affiche", async ({ page }) => {
  await page.route(/assets\/(fr|en)-.*\.js/, (route) => route.abort());
  await page.goto("/");
  await expect(
    page.getByText("The language could not be loaded. Please reload the page."),
  ).toBeVisible();
  await expect(
    page.getByText("La langue n'a pas pu être chargée. Recharge la page."),
  ).toBeVisible();
});

test("pas de défilement horizontal à 320 px en anglais", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await page.getByRole("button", { name: "Langue" }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByLabel("Card list")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
