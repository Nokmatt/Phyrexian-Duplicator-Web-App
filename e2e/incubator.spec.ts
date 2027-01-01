import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { PDFDocument } from "@cantoo/pdf-lib";
import { expect, type Page, test } from "@playwright/test";

const IMAGE = "tests/fixtures/card.png";

/** Aucune carte de ces essais n'existe chez Scryfall : le moindre appel est une erreur. */
async function refuseNetwork(page: Page) {
  const calls: string[] = [];
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) => {
    calls.push(route.request().url());
    return route.fulfill({ status: 404, json: {} });
  });
  return calls;
}

const choose = (page: Page, name: string) =>
  page.locator(`input[type=file][aria-label="Choisir une image : ${name}"]`);

async function fill(page: Page, name: string) {
  await page.goto("/incubator");
  await choose(page, "Image de la carte").setInputFiles(IMAGE);
  await page.getByLabel("Nom", { exact: true }).fill(name);
}

test("54 E1+E2 : une carte à soi entre dans le deck, survit au rechargement et s'imprime", async ({
  page,
}) => {
  const calls = await refuseNetwork(page);
  await fill(page, "Chirurgien gobelin");
  await page.getByLabel("Quantité").fill("2");
  await expect(page.getByText(/DPI/).first()).toBeVisible();
  await page.getByRole("button", { name: "Ajouter au deck", exact: true }).click();
  await expect(page.getByText("2 × Chirurgien gobelin dans le deck.")).toBeVisible();

  await page.getByRole("link", { name: "Voir le deck" }).click();
  const image = page.getByRole("img", { name: "Chirurgien gobelin" });
  await expect(image).toBeVisible();
  await page.reload();
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((each: HTMLImageElement) => each.naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.getByText("Carte à toi")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Créatures/ })).toBeVisible();

  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  const pdf = await PDFDocument.load(await readFile(await (await waiting).path()));
  expect(pdf.getPageCount()).toBe(1);
  expect(calls.filter((url) => !url.includes("backs.scryfall.io"))).toEqual([]);
});

test("54 E3 : deux faces, et une phrase claire quand il manque quelque chose", async ({ page }) => {
  await refuseNetwork(page);
  await page.goto("/incubator");
  const add = page.getByRole("button", { name: "Ajouter au deck", exact: true });
  await add.click();
  await expect(page.getByRole("alert")).toHaveText("Donne un nom à la carte.");
  await page.getByLabel("Nom", { exact: true }).fill("Loup [test]");
  await add.click();
  await expect(page.getByRole("alert")).toContainText("retire les crochets");
  await page.getByLabel("Nom", { exact: true }).fill("Loup");
  await page.getByText("Deux faces").click();
  await choose(page, "Recto").setInputFiles(IMAGE);
  await add.click();
  await expect(page.getByRole("alert")).toHaveText("Choisis l'image de chaque face.");
  await choose(page, "Verso").setInputFiles("package.json");
  await expect(page.getByRole("alert")).toContainText("Cette image ne s'ouvre pas");
  await choose(page, "Verso").setInputFiles(IMAGE);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await add.click();
  await page.getByRole("link", { name: "Voir le deck" }).click();
  await expect(page.getByRole("img", { name: "Loup" })).toHaveCount(2);
});

test("54 E4 : gardée sans l'ajouter, ajoutée plus tard, puis supprimée après confirmation", async ({
  page,
}) => {
  await refuseNetwork(page);
  await fill(page, "Dragon à moi");
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  await expect(page.getByText("Dragon à moi est dans tes cartes.")).toBeVisible();
  await page.reload();
  const mine = page.getByRole("heading", { name: "Dragon à moi" });
  await expect(mine).toBeVisible();
  await page.getByRole("button", { name: "Ajouter Dragon à moi au deck" }).click();
  await expect(page.getByText("1 × Dragon à moi dans le deck.")).toBeVisible();

  await page.getByRole("button", { name: "Supprimer Dragon à moi de tes cartes" }).click();
  const question = page.getByRole("dialog");
  await expect(question).toContainText("n'auront plus son image");
  await question.getByRole("button", { name: "Annuler" }).click();
  await expect(mine).toBeVisible();
  await page.getByRole("button", { name: "Supprimer Dragon à moi de tes cartes" }).click();
  await question.getByRole("button", { name: "Supprimer" }).click();
  await expect(mine).toHaveCount(0);

  // Le PDF s'arrête en nommant la carte, plutôt que de sortir une case vide.
  await page.getByRole("link", { name: "Duplicator", exact: true }).click();
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  await expect(
    page
      .getByText(/Dragon à moi/)
      .filter({ hasText: "image" })
      .first(),
  ).toBeVisible();
});

test("54 E5 : un deck exporté emporte ses cartes à soi sur un autre appareil", async ({
  page,
  browser,
}) => {
  await refuseNetwork(page);
  await fill(page, "Chirurgien gobelin");
  await page.getByRole("button", { name: "Ajouter au deck", exact: true }).click();
  await expect(page.getByText("1 × Chirurgien gobelin dans le deck.")).toBeVisible();
  await page.getByRole("link", { name: "Vault" }).click();
  await page.getByRole("button", { name: "Enregistrer le deck" }).click();
  await page.getByLabel("Nom du deck").fill("Essai");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Essai" })).toBeVisible();
  await page.getByRole("button", { name: /Plus d'actions|Autres actions/ }).click();
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: /Exporter/ }).click();
  const file = await (await waiting).path();

  const other = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  await refuseNetwork(other);
  await other.goto("/library");
  await other.locator("input[type=file]").setInputFiles({
    name: "Essai.json",
    mimeType: "application/json",
    buffer: await readFile(file),
  });
  await expect(other.getByRole("heading", { name: "Essai" })).toBeVisible();
  await other.goto("/incubator");
  await expect(other.getByRole("heading", { name: "Chirurgien gobelin" })).toBeVisible();
  await other.context().close();
});

for (const width of [320, 1280])
  test(`54 E6 : Incubator sans débordement ni défaut d'accessibilité à ${width} px`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 800 });
    await refuseNetwork(page);
    await fill(page, "Dragon");
    await page.getByText("Deux faces").click();
    await choose(page, "Verso").setInputFiles(IMAGE);
    await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
    await expect(page.getByRole("heading", { name: "Dragon" })).toBeVisible();
    await choose(page, "Image de la carte").setInputFiles(IMAGE);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: `test-results/incubator-${width}.png`, fullPage: true });
  });
