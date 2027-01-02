import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("Un jeton créé reste dans la section Tokens après rechargement", async ({ page }) => {
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Ajouter une carte personnalisée" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=file]").setInputFiles("tests/fixtures/card.jpg");
  await dialog.getByLabel("Nom (facultatif)").fill("Trésor local");
  await dialog.getByLabel("Type (facultatif)").selectOption({ value: "tokens" });
  await dialog.getByRole("button", { name: "Ajouter au deck" }).click();
  const list = page.getByLabel("Liste de cartes");
  await expect(list).toHaveValue(/^Tokens\n1 Trésor local \(PERSO\)/);
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(list).toHaveValue(/^Tokens\n1 Trésor local \(PERSO\)/);
  await expect(page.getByRole("img", { name: "Trésor local" })).toBeVisible();
});
test("125 E1+E2+E3 : une image de l'appareil devient une carte du deck", async ({ page }) => {
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.goto("/");
  const open = page.getByRole("button", { name: "Ajouter une carte personnalisée" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Ajouter une carte personnalisée" });
  await dialog.getByRole("button", { name: "Ajouter au deck" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Choisis l'image de chaque face.");
  await dialog.locator("input[type=file]").setInputFiles({
    name: "mon_dragon-2.jpg",
    mimeType: "image/jpeg",
    buffer: await (await import("node:fs/promises")).readFile("tests/fixtures/card.jpg"),
  });
  await expect(dialog.getByLabel("Nom (facultatif)")).toHaveAttribute(
    "placeholder",
    "mon dragon 2",
  );
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await dialog.getByRole("button", { name: "Ajouter au deck" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Liste de cartes")).toHaveValue(/^1 mon dragon 2 \(PERSO\) /);
  await expect(page.getByRole("img", { name: "mon dragon 2" })).toBeVisible();

  // Les deux commandes restent sous la liste.
  await expect(open).toHaveCount(1);
  const above = await page.getByLabel("Liste de cartes").boundingBox();
  const byName = page.getByRole("button", { name: "Ajouter une carte", exact: true });
  const below = await byName.boundingBox();
  expect(below?.x ?? 0).toBeGreaterThanOrEqual(above?.x ?? 0);
  // L'autre bouton est juste à côté : on voit qu'ils ne font pas la même chose.
  expect((await open.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(below?.y ?? 0);
  expect(below?.y ?? 0).toBeGreaterThanOrEqual((above?.y ?? 0) + (above?.height ?? 0));

  await open.click();
  await dialog.locator("input[type=file]").setInputFiles("tests/fixtures/card.jpg");
  await dialog.getByLabel("Nom (facultatif)").fill("Grand ver");
  await dialog.getByLabel("Type (facultatif)").selectOption("Créature");
  await dialog.getByLabel("Quantité").fill("2");
  await dialog.getByRole("button", { name: "Ajouter au deck" }).click();
  await expect(page.getByRole("button", { name: "Créatures 2" })).toBeVisible();
  await page.getByRole("link", { name: "Incubator" }).first().click();
  await expect(page.getByRole("heading", { name: "Grand ver" })).toBeVisible();
});

test("132 E1 : une carte officielle s'ajoute au deck par son nom, français ou anglais", async ({
  page,
}) => {
  const image = "https://cards.scryfall.io/normal/front/0/0/a.png";
  const thrower = {
    id: "a",
    oracle_id: "o",
    name: "Rage Thrower",
    printed_name: "Lance-rage",
    set: "isd",
    collector_number: "157",
    lang: "fr",
    type_line: "Creature — Human Shaman",
    image_status: "highres_scan",
    image_uris: { normal: image, png: image, art_crop: image },
  };
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.png" }),
  );
  await page.route("https://api.scryfall.com/cards/collection", (route) =>
    route.fulfill({ json: { data: [thrower], not_found: [] } }),
  );
  await page.route("https://api.scryfall.com/cards/search?**", (route) =>
    route.fulfill({ json: { data: [thrower], has_more: false } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Ajouter une carte", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Ajouter une carte" });
  await dialog.getByLabel("Nom de la carte").fill("lance");
  await dialog.getByRole("option", { name: /Lance-rage/ }).click();
  await expect(dialog.getByLabel("Nom de la carte")).toHaveValue("Lance-rage");
  await dialog.getByLabel("Quantité").fill("3");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await dialog.getByRole("button", { name: "Ajouter au deck" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Liste de cartes")).toHaveValue("3 Rage Thrower");
  await expect(page.getByRole("img", { name: "Rage Thrower" })).toBeVisible();
});
