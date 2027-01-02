import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const choose = (page: Page, name: string) => page.getByText(name, { exact: true }).click();
const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.goto("/incubator");
});

test("131 E1 : un planeswalker a ses capacités, avec leur coût, à ajouter, ranger et retirer", async ({
  page,
}) => {
  await page.getByRole("combobox", { name: "Type", exact: true }).selectOption("Planeswalker");
  await expect(field(page, "Loyauté")).toHaveValue("4");
  const first = group(page, "Capacité 1");
  await expect(first.getByLabel("Coût de loyauté")).toHaveValue("+1");
  await first.getByLabel("Coût de loyauté").fill("+2");
  // Une espace à la fin reste pendant la frappe.
  await first.getByLabel("Texte").press("End");
  await first.getByLabel("Texte").pressSequentially(" Puis ");
  await expect(first.getByLabel("Texte")).toHaveValue("Piochez une carte. Puis ");
  await first.getByLabel("Texte").fill("Gagnez 2 points de vie.");
  await page.getByRole("button", { name: "Ajouter une capacité" }).click();
  await expect(group(page, "Capacité 4")).toBeVisible();
  await page.getByRole("button", { name: "Descendre : Capacité 1" }).click();
  await expect(group(page, "Capacité 2").getByLabel("Coût de loyauté")).toHaveValue("+2");
  await page.getByRole("button", { name: "Supprimer : Capacité 4" }).click();
  await page.getByText("Tout le texte, à la main").click();
  await expect(field(page, "Texte de règles")).toHaveValue(
    "−2 : Piochez une carte.\n+2 : Gagnez 2 points de vie.\n−7 : Piochez une carte.",
  );
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(group(page, "Capacité 4")).toBeVisible();
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
});

test("131 E2 : chaque type propose ses modèles, et changer de type ne laisse pas d'exemple", async ({
  page,
}) => {
  await choose(page, "Montée de niveau");
  await expect(field(page, "Niveaux").first()).toHaveValue("1-3");
  await group(page, "Palier 2").getByLabel("Force et endurance").fill("6/6");
  await choose(page, "Créature-saga");
  await expect(field(page, "Chapitres").nth(2)).toHaveValue("III");
  await expect(field(page, "Ligne de type")).toHaveValue("Créature-enchantement : saga");

  await page.getByRole("combobox", { name: "Type", exact: true }).selectOption("Enchantement");
  await choose(page, "Classe");
  await expect(field(page, "Coût du niveau")).toHaveCount(2);
  await field(page, "Coût du niveau").first().fill("3W");
  await expect(field(page, "Coût du niveau").first()).toHaveValue("3W");

  await page.getByRole("combobox", { name: "Type", exact: true }).selectOption("Terrain");
  await page.getByRole("checkbox", { name: "Vert" }).check({ force: true });
  await page.getByRole("checkbox", { name: "Bleu" }).check({ force: true });
  await expect(field(page, "Texte de règles")).toHaveValue("{T} : Ajoutez {U} ou {G}.");

  await page.getByRole("combobox", { name: "Type", exact: true }).selectOption("Bataille");
  await expect(field(page, "Défense")).toHaveValue("4");
  await expect(field(page, "Ligne de type")).toHaveValue("Bataille : siège");
  await expect(field(page, "Texte de règles")).toHaveValue("");
});
