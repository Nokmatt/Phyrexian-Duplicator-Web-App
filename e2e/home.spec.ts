import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("l'accueil s'affiche sans défaut d'accessibilité détecté", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Phyrexian Foundry");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
