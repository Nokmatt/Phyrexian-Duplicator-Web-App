import { expect, test } from "@playwright/test";
import { desktopFile } from "../tests/fixtures/desktop-deck.ts";

const file = (text: string) => ({
  name: "Deck du bureau.json",
  mimeType: "application/json",
  buffer: Buffer.from(text),
});

test("76 : un deck de l'application de bureau s'importe et s'ouvre, sans rien chercher", async ({
  page,
}) => {
  const searches: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("api.scryfall.com")) searches.push(request.url());
  });
  await page.route(/cards\.scryfall\.io|gatherer-static/, (route) =>
    route.fulfill({ path: "tests/fixtures/card.png" }),
  );
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/library");
  const input = page.locator('input[type="file"]');
  await input.setInputFiles(file(desktopFile()));
  const status = page.getByRole("status").first();
  await expect(status).toHaveText(
    "Deck importé : Deck du bureau. 2 cartes avaient une image à toi, restée sur ton PC : ajoute-les avec Incubator.",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(searches).toEqual([]);

  await page.getByRole("button", { name: /^Ouvrir/ }).click();
  await expect(page.getByLabel("Quantité de Anneau essai", { exact: true })).toHaveValue("3");
  await expect(page.getByLabel("Quantité de Chef essai", { exact: true })).toHaveValue("1");

  await page.goto("/library");
  await input.setInputFiles(file(desktopFile().slice(0, -40)));
  await expect(status).toHaveText(
    "Fichier refusé : ce n'est pas un deck valide. Rien n'a été importé.",
  );
});
