import { test, expect } from "./fixtures";

test("un visuel personnalisé peut être choisi sans édition initiale", async ({ page }) => {
  const job = {job_id: "job", status: "complete", stage: "Terminé", completed: 1, total: 1, problems: [], cancellation_requested: false,
    entries: [{index: 0, name: "Carte sans édition", quantity: 1, board: "mainboard", selected: null, candidates: [], selected_images: [], copy_selections: [], images_by_printing: {}}]};
  await page.route("**/api/preparations", async route => route.fulfill({ json: {job_id: "job"} }));
  await page.route("**/api/preparations/job", async route => route.fulfill({ json: job }));
  await page.route("**/custom-image", async route => route.fulfill({ json: {printing_id: "custom:abc", asset_id: "abc", width_px: 750, height_px: 1050, dpi: 300, format: "PNG"} }));
  await page.route("**/images/abc/thumbnail", async route => route.fulfill({ status: 204 }));
  let saved: unknown = null;
  await page.route("**/selections", async route => { saved = route.request().postDataJSON(); await route.fulfill({ json: job }); });
  await page.goto("/");
  await page.getByLabel("Decklist", { exact: true }).fill("Carte sans édition");
  await page.getByRole("button", {name: /Préparer les visuels/}).click();
  await expect(page.getByText("Carte sans édition").first()).toBeVisible();
  await page.getByRole("button", {name: /Choisir.*édition/i}).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[type="file"]').setInputFiles({name:"custom.png", mimeType:"image/png", buffer: Buffer.from("test")});
  await expect(dialog.getByText("300 DPI", {exact:false}).first()).toBeVisible();
  await dialog.getByRole("button", {name:"Appliquer les choix"}).click();
  expect(saved).toEqual([{printing_id:"custom:abc", face_mode:"both"}]);
});
