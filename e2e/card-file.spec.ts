import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { keepUnfolded } from "./editor.ts";

const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const ART = `input[type=file][aria-label="Choisir l'illustration"]`;

async function start(page: Page) {
  await keepUnfolded(page);
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.goto("/incubator");
}

test("59 E1 : une carte exportée se rouvre ailleurs avec tous ses réglages", async ({
  page,
  browser,
}) => {
  await start(page);
  await field(page, "Nom").fill("Garde du bourg");
  await field(page, "Texte de règles").fill("Vigilance");
  await page.locator(ART).setInputFiles("tests/fixtures/card.jpg");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  // Le verso affiché ne donne pas son nom au fichier.
  await page.getByRole("button", { name: "Ajouter un verso" }).click();
  await field(page, "Nom").fill("Loup de la lande");
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter" }).click();
  const download = await waiting;
  expect(download.suggestedFilename().replaceAll("_", " ")).toBe("Garde du bourg.json");
  const buffer = await readFile(await download.path());

  const other = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  await start(other);
  const open = other.locator('input[type=file][aria-label="Ouvrir un fichier"]');
  const send = (content: Buffer) =>
    open.setInputFiles({ name: "carte.json", mimeType: "application/json", buffer: content });
  await send(Buffer.from('{"deck": 1}'));
  await expect(other.getByRole("alert")).toHaveText(
    "Ce fichier ne contient pas de carte exportée depuis Incubator.",
  );
  await send(buffer);
  await expect(field(other, "Nom")).toHaveValue("Garde du bourg");
  await expect(field(other, "Texte de règles")).toHaveValue("Vigilance");
  await expect(other.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  await expect(other.getByRole("heading", { name: "Garde du bourg" })).toBeVisible();
  // Rouvrir le même fichier n'ajoute pas de double.
  await send(buffer);
  await expect(other.getByRole("button", { name: "Modifier Garde du bourg" })).toHaveCount(1);
  await other.context().close();
});

test("59 E2 : deux onglets sur la même carte, aucun n'efface l'autre en silence", async ({
  page,
  context,
}) => {
  await start(page);
  await field(page, "Nom").fill("Commune");
  await page.waitForTimeout(600);
  const second = await context.newPage();
  await start(second);
  await expect(field(second, "Nom")).toHaveValue("Commune");
  await field(second, "Nom").fill("Version du second");
  await second.waitForTimeout(600);

  await field(page, "Nom").fill("Version du premier");
  const conflict = page.getByText("Un autre onglet a modifié cette carte aussi.");
  await expect(conflict).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Celle de l'autre onglet" }).click();
  await expect(field(page, "Nom")).toHaveValue("Version du second");
  await expect(conflict).toHaveCount(0);
  // L'autre choix reste à un clic, et s'enregistre sans nouvelle question.
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(field(page, "Nom")).toHaveValue("Version du premier");
  await page.waitForTimeout(600);
  await expect(conflict).toHaveCount(0);
  await page.reload();
  await expect(field(page, "Nom")).toHaveValue("Version du premier");
});

test("59 E3 : un texte qui se confond avec le fond est signalé", async ({ page }) => {
  await start(page);
  await field(page, "Coût de mana").fill("b");
  await field(page, "Texte de règles").fill("Menace");
  const warning = page.getByText("Le texte se lit mal sur ce fond.");
  await expect(page.getByRole("slider", { name: "Opacité des fonds de texte" })).toHaveValue("85");
  await expect(warning).toHaveCount(0);
  await page.getByRole("slider", { name: "Opacité des fonds de texte" }).fill("0");
  await expect(warning).toBeVisible();
  await page.getByText("Grande illustration").click();
  await expect(warning).toHaveCount(0);
});
