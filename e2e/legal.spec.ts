import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const pagesFr = [
  ["/legal/conditions", "Conditions d'utilisation"],
  ["/legal/mentions", "Mentions légales"],
  ["/legal/confidentialite", "Confidentialité"],
  ["/legal/cookies", "Cookies et stockage local"],
  ["/legal/propriete", "Propriété intellectuelle"],
  ["/legal/credits", "Crédits"],
  ["/legal/contact", "Contact"],
] as const;

const pagesEn = [
  ["/legal/conditions", "Terms of use"],
  ["/legal/mentions", "Legal notice"],
  ["/legal/confidentialite", "Privacy"],
  ["/legal/cookies", "Cookies and local storage"],
  ["/legal/propriete", "Intellectual property"],
  ["/legal/credits", "Credits"],
  ["/legal/contact", "Contact"],
] as const;

for (const [path, title] of pagesFr) {
  test(`page légale française ${path} : titre et bandeau provisoire`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(
      page.getByText("Texte provisoire, à compléter avant la mise en ligne"),
    ).toBeVisible();
    await expect(page.getByRole("contentinfo")).toHaveText(
      "Site de fans non officiel, sans lien avec Wizards of the Coast. Images issues de Scryfall, de Gatherer et du site de Wizards.",
    );
  });
}

for (const [path, title] of pagesEn) {
  test(`page légale anglaise ${path} : titre et bandeau provisoire`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Langue" }).click();
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByText("Draft text, to be completed before launch")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toHaveText(
      "Unofficial fan site, not affiliated with Wizards of the Coast. Images from Scryfall, Gatherer and the Wizards website.",
    );
  });
}

test("les sept liens du pied de page s'ouvrent au clavier en français", async ({ page }) => {
  for (const [path, title] of pagesFr) {
    await page.goto("/");
    // Une touche envoyée avant l'affichage de la page partirait dans le vide.
    await expect(page.locator(`a[href="${path}"]`)).toBeVisible();
    await page.keyboard.press("Tab");
    let reached = false;
    for (let i = 0; i < 40 && !reached; i++) {
      const href = await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.getAttribute("href"),
      );
      if (href === path) {
        reached = true;
      } else {
        await page.keyboard.press("Tab");
      }
    }
    expect(reached, `lien ${path} atteint au clavier`).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
});

test("les sept liens du pied de page sont présents en anglais", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Langue" }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const legalNav = page.getByRole("navigation", { name: "Legal information" });
  await expect(legalNav.getByRole("link")).toHaveCount(7);
  await legalNav.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy");
});

test("les mentions indiquent À compléter pour l'éditeur, l'hébergeur et le contact", async ({
  page,
}) => {
  await page.goto("/legal/mentions");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mentions légales");
  await expect(page.getByText("À compléter.", { exact: true })).toHaveCount(3);
});

test("confidentialité et cookies : decks, langue et thème gardés, et comment les effacer (français)", async ({
  page,
}) => {
  for (const path of ["/legal/confidentialite", "/legal/cookies"]) {
    await page.goto(path);
    await expect(page.getByText(/Vos decks enregistrés/)).toBeVisible();
    await expect(
      page.getByText(/La langue et le thème sont gardés dans le navigateur/),
    ).toBeVisible();
    await expect(
      page.getByText(/supprimez les données du site dans les réglages de votre navigateur/),
    ).toBeVisible();
  }
});

test("confidentialité et cookies : decks, langue et thème gardés, et comment les effacer (anglais)", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Langue" }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  for (const path of ["/legal/confidentialite", "/legal/cookies"]) {
    await page.goto(path);
    await expect(page.getByText(/Your saved decks/)).toBeVisible();
    await expect(page.getByText(/The language and theme are kept in the browser/)).toBeVisible();
    await expect(page.getByText(/delete the site's data in your browser's settings/)).toBeVisible();
  }
});

test("la confidentialité écrit les faits exacts sans dire qu'aucune donnée n'est traitée", async ({
  page,
}) => {
  await page.goto("/legal/confidentialite");
  await expect(
    page.getByText("Aucun serveur de Phyrexian Foundry ne traite vos listes"),
  ).toBeVisible();
  await expect(page.getByText(/Scryfall, qui reçoit donc votre adresse IP/)).toBeVisible();
  await expect(
    page.getByText("La langue et le thème sont gardés dans le navigateur"),
  ).toBeVisible();
  await expect(page.getByText("Aucun traceur publicitaire n'est installé")).toBeVisible();
  await expect(page.getByText("aucune donnée n'est traitée")).toHaveCount(0);
});

test("une adresse inconnue sous /legal/ mène à la page introuvable", async ({ page }) => {
  await page.goto("/legal/inconnu");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page introuvable");
});

test("aucun défaut d'accessibilité détecté sur une page légale", async ({ page }) => {
  await page.goto("/legal/conditions");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Conditions d'utilisation");
  await page.evaluate(() => Promise.all(document.getAnimations().map((item) => item.finished)));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("page légale sans défilement horizontal à 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/legal/mentions");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mentions légales");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
