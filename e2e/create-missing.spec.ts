import { expect, type Page, test } from "@playwright/test";

async function start(page: Page) {
  await page.route("**/aide/**", (route) => route.fulfill({ status: 404, json: {} }));
  await page.route(/scryfall\.(com|io)/, (route) => route.fulfill({ status: 404, json: {} }));
  await page.route("https://api.scryfall.com/cards/collection", (route) => {
    const { identifiers } = route.request().postDataJSON() as { identifiers: object[] };
    return route.fulfill({ json: { data: [], not_found: identifiers } });
  });
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill("3 Dragon maison\n2 Autre invention");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await page.getByRole("button", { name: "Créer dans Incubator : Dragon maison" }).click();
  await expect(
    page.getByText("Ta carte prendra la place de Dragon maison dans le deck."),
  ).toBeVisible();
}

test("61 E1 : une carte introuvable se dessine et prend sa place, avec sa quantité", async ({
  page,
}) => {
  await start(page);
  const name = page.getByRole("textbox", { name: "Nom", exact: true });
  await expect(name).toHaveValue("Dragon maison");
  await page.getByRole("button", { name: "Mettre dans le deck" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("img", { name: "Dragon maison" })).toBeVisible();
  await expect(page.getByLabel(/Quantité/).first()).toHaveValue("3");
  // L'autre carte introuvable attend toujours, à sa place.
  await expect(
    page.getByRole("button", { name: "Créer dans Incubator : Autre invention" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Créer dans Incubator : Dragon/ })).toHaveCount(0);
});

test("61 E2 : une image toute faite prend aussi la place d'une carte introuvable", async ({
  page,
}) => {
  await start(page);
  await page.getByText("Partir d'une image").click();
  await expect(page.getByRole("textbox", { name: "Nom" })).toHaveValue("Dragon maison");
  await page
    .locator('input[type=file][aria-label="Choisir une image : Image de la carte"]')
    .setInputFiles("tests/fixtures/card.png");
  await page.getByRole("button", { name: "Mettre dans le deck" }).click();
  await expect(page.getByRole("img", { name: "Dragon maison" })).toBeVisible();
  await expect(page.getByLabel(/Quantité/).first()).toHaveValue("3");
});
