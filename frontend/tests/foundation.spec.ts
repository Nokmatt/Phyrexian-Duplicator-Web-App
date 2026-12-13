import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("la page de fondation est accessible et annonce son état", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Phyrexian Duplicator" })).toBeVisible();
  await expect(page.getByText(/Socle de développement/)).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
