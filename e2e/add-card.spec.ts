import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("125 E1+E2+E3 : une image de l'appareil devient une carte du deck", async ({ page }) => {
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.goto("/");
  const open = page.getByRole("button", { name: "Ajouter une carte" });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Ajouter une carte" });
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
