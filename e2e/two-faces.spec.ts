import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const ART = 'input[type=file][aria-label="Choisir l\'illustration"]';
const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const face = (page: Page, name: string) => page.getByText(name, { exact: true });

async function start(page: Page) {
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.goto("/incubator");
  await field(page, "Nom").fill("Garde du bourg");
  await field(page, "Coût de mana").fill("1r");
}

test("58 E1+E2 : recto et verso se dessinent, s'annulent, et entrent dans le deck", async ({
  page,
}) => {
  await start(page);
  await page.getByRole("button", { name: "Ajouter un verso" }).click();
  await expect(field(page, "Nom")).toHaveValue("");
  await field(page, "Nom").fill("Loup de la lande");
  await field(page, "Force et endurance").fill("3/3");
  await page.locator(ART).setInputFiles("tests/fixtures/card.jpg");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();

  // Chaque face garde ses réglages et son illustration.
  await face(page, "Recto").click();
  await expect(field(page, "Nom")).toHaveValue("Garde du bourg");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toHaveCount(0);

  await page.getByRole("button", { name: "Retirer le verso" }).click();
  await expect(page.getByRole("radio", { name: "Verso" })).toHaveCount(0);
  await page.getByRole("button", { name: "Annuler" }).click();
  await face(page, "Verso").click();
  await expect(field(page, "Nom")).toHaveValue("Loup de la lande");

  // Le brouillon revient avec ses deux faces.
  await page.waitForTimeout(600);
  await page.reload();
  await expect(field(page, "Nom")).toHaveValue("Garde du bourg");
  await face(page, "Verso").click();
  await expect(field(page, "Nom")).toHaveValue("Loup de la lande");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();

  await page.getByRole("button", { name: "Ajouter une carte personnalisée" }).click();
  await page.getByRole("link", { name: "Voir le deck" }).click();
  for (const name of ["Garde du bourg", "Loup de la lande"])
    await expect
      .poll(() =>
        page
          .getByRole("img", { name, exact: true })
          .evaluate((image: HTMLImageElement) => `${image.naturalWidth}×${image.naturalHeight}`),
      )
      .toBe("1500×2100");
});

test("58 E3 : une carte à deux faces voyage avec le deck, et se reprend entière", async ({
  page: first,
  browser,
}) => {
  await start(first);
  await first.getByRole("button", { name: "Ajouter un verso" }).click();
  await field(first, "Nom").fill("Loup de la lande");
  await first.locator(ART).setInputFiles("tests/fixtures/card.jpg");
  await expect(first.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  await first.getByRole("button", { name: "Ajouter une carte personnalisée" }).click();
  await expect(first.getByText("1 × Garde du bourg dans le deck.")).toBeVisible();
  await first.getByRole("link", { name: "Vault" }).click();
  await first.getByRole("button", { name: "Enregistrer le deck" }).click();
  await first.getByLabel("Nom du deck").fill("Essai");
  await first.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await first.getByRole("button", { name: /Plus d'actions|Autres actions/ }).click();
  const waiting = first.waitForEvent("download");
  await first.getByRole("button", { name: /Exporter/ }).click();
  const buffer = await readFile(await (await waiting).path());

  const page = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  await page.goto("/library");
  const file = { name: "Essai.json", mimeType: "application/json", buffer };
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(page.getByRole("heading", { name: "Essai" })).toBeVisible();
  await page.goto("/incubator");
  await page.getByRole("button", { name: "Modifier Garde du bourg" }).click();
  await expect(field(page, "Nom")).toHaveValue("Garde du bourg");
  await face(page, "Verso").click();
  await expect(field(page, "Nom")).toHaveValue("Loup de la lande");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  await page.context().close();
});

test("58 E4 : un planeswalker a une loyauté, et ses capacités un écusson", async ({ page }) => {
  await start(page);
  const canvas = page.getByRole("img", { name: /^Aperçu/ });
  const pixels = () => canvas.evaluate((each) => (each as HTMLCanvasElement).toDataURL().length);
  await page.getByRole("combobox", { name: "Type", exact: true }).selectOption("Planeswalker");
  await field(page, "Loyauté").fill("4");
  await page.getByText("Tout le texte, à la main", { exact: true }).click();
  await field(page, "Texte de règles").fill("Plus un : piochez.");
  await expect(page.getByText(/commence la ligne par \+1 :/)).toBeVisible();
  const before = await pixels();
  await field(page, "Texte de règles").fill("+1 : piochez.\n-2 : défaussez.\n-7 : gagnez.");
  await expect.poll(pixels).not.toBe(before);
  await expect(page.getByRole("list", { name: "À vérifier" })).toHaveCount(0);
  const badge = page.getByRole("button", { name: "Symbole spécial 2", exact: true });
  await badge.click();
  const x = page.getByRole("slider", { name: "Position horizontale", exact: true });
  const first = await pixels();
  await x.fill("230");
  await expect.poll(pixels).not.toBe(first);
  await page.getByRole("button", { name: "Symbole spécial 1", exact: true }).click();
  await expect(x).toHaveValue("0");
  await badge.click();
  await expect(x).toHaveValue("230");
  await badge.click();

  await page.getByRole("button", { name: "Ajouter un verso" }).click();
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await expect.poll(overflow).toBeLessThanOrEqual(0);
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
