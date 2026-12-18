import { expect, test } from "./fixtures";

const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=", "base64");
const image = (id: string, dpi: number) => ({ asset_id: id, dpi, width_px: 750, height_px: 1050, face_index: 0 });
function entry(index: number, name: string, dpi: number) {
  const card = { id: `edition-${index}`, name, lang: "en", set_name: "Test", type_line: "Creature" };
  return { index, name, board: "mainboard", quantity: 1, selected: card, candidates: [card], selected_images: [image(`image-${index}`, dpi)], copy_selections: [{ printing_id: card.id, face_mode: "both" }], images_by_printing: { [card.id]: [image(`image-${index}`, dpi)] } };
}
async function mountDeck(page: import("@playwright/test").Page, entries: ReturnType<typeof entry>[]) {
  await page.route("**/api/preparations", r => r.fulfill({ status: 202, json: { job_id: "quality" } }));
  await page.route("**/api/preparations/quality/images/**", r => r.fulfill({ status: 200, contentType: "image/png", body: pixel }));
  await page.route("**/api/preparations/quality", r => r.fulfill({ json: { job_id: "quality", status: "complete", stage: "Terminé", completed: entries.length, total: entries.length, entries, problems: [], cancellation_requested: false } }));
  await page.goto("/"); await page.getByLabel("Decklist", { exact: true }).fill("1 Forest");
  await page.getByRole("button", { name: /Préparer les visuels/ }).click();
  await expect(page.getByText("Préparation terminée.")).toBeVisible();
}

test("la vue qualité vérifie chaque exemplaire et restaure la recherche", async ({ page }) => {
  const high = entry(0, "Forest", 300); const copies = entry(1, "Island", 300);
  copies.quantity = 2;
  copies.copy_selections.push({ printing_id: "second", face_mode: "both" });
  Object.assign(copies.images_by_printing, { second: [image("second", 100)] });
  await mountDeck(page, [high, copies]);
  const search = page.getByLabel("Rechercher une carte"); await search.fill("Forest");
  await page.getByRole("button", { name: "Voir les visuels à vérifier (1)" }).click();
  await expect(page.locator(".deck-card")).toHaveCount(1);
  await expect(page.locator(".deck-card")).toContainText("Island");
  await expect(page.locator(".deck-card")).toContainText("100 DPI");
  await page.getByRole("button", { name: /Quitter la vue qualité/ }).click();
  await expect(search).toHaveValue("Forest");
  await expect(page.locator(".deck-card")).toContainText("Forest");
});

for (const count of [100, 250]) test(`affiche et filtre ${count} cartes synthétiques`, async ({ page }) => {
  const rows = Array.from({ length: count }, (_, i) => entry(i, `Card ${i}`, 300));
  const started = Date.now(); await mountDeck(page, rows);
  await expect(page.locator(".deck-card").first()).toBeVisible();
  const mounted = await page.locator(".deck-card").count();
  expect(mounted).toBeLessThan(count);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".deck-card").filter({hasText: `Card ${count - 1}`})).toBeVisible();
  await page.getByLabel("Rechercher une carte").fill(`Card ${count - 1}`);
  await expect(page.locator(".deck-card")).toHaveCount(1);
  console.log(`${count} cartes, préparation simulée et recherche : ${Date.now() - started} ms (navigateur local, mock réseau)`);
});

test("classe les types français et les cartes multitypes", async ({ page }) => {
  const instant = entry(0, "Eclair", 300); instant.selected.type_line = "Éphémère";
  const enchantment = entry(1, "Mixte", 300); enchantment.selected.type_line = "Enchantement-artefact";
  const creature = entry(2, "Créature mixte", 300); creature.selected.type_line = "Enchantement : créature";
  const planeswalker = entry(3, "Planeswalker mixte", 300); planeswalker.selected.type_line = "Créature planeswalker";
  await mountDeck(page, [instant, enchantment, creature, planeswalker]);
  for (const name of ["Éphémères (1)", "Enchantements (1)", "Créatures (1)", "Planeswalkers (1)"]) {
    await expect(page.getByRole("heading", {name})).toBeVisible();
  }
});


test("la carte focalisée survit au défilement et au retour du dialogue", async ({ page }) => {
  const rows = Array.from({ length: 250 }, (_, i) => entry(i, `Card ${i}`, 300));
  await mountDeck(page, rows);
  const first = page.getByRole("button", { name: "Choisir l’édition de Card 0", exact: true });
  await first.focus(); await expect(first).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(first).toBeFocused();
  await first.click();
  const dialog = page.getByRole("dialog"); await expect(dialog).toBeVisible();
  await dialog.getByRole("button", {name: "Fermer", exact: true}).click();
  await expect(first).toBeFocused();
});

test("la navigation au clavier charge un bloc hors écran", async ({ page }) => {
  const rows = Array.from({ length: 250 }, (_, i) => entry(i, `Card ${i}`, 300));
  await mountDeck(page, rows);
  const placeholder = page.locator(".deck-chunk-placeholder button").first();
  await expect(placeholder).toBeAttached();
  await placeholder.focus();
  await expect.poll(async () => page.evaluate(() => document.activeElement?.className)).toBe("deck-card-image");
  await expect(page.locator(".deck-card-image:focus")).toBeVisible();
});

test("une carte retirée ne produit pas d’alerte et peut être réajoutée", async ({ page }) => {
  const active = entry(0, "Forest", 300);
  const removed = entry(1, "Island", 100); removed.quantity = 0; removed.copy_selections = [];
  let body: unknown;
  await page.route("**/api/preparations/quality/entries/1", async route => {
    body = route.request().postDataJSON();
    const restored = {...removed, quantity: 1, copy_selections:[{printing_id:removed.selected.id,face_mode:"both"}]};
    await route.fulfill({json:{job_id:"quality",status:"complete",stage:"Terminé",completed:2,total:2,entries:[active,restored],problems:[],cancellation_requested:false}});
  });
  await mountDeck(page, [active, removed]);
  await expect(page.getByRole("button", {name:/Voir les visuels à vérifier/})).toHaveCount(0);
  await page.getByText("Cartes retirées de l’impression (1)").click();
  await page.getByRole("button", {name:"Réajouter Island"}).click();
  expect(body).toEqual({quantity:1});
  await expect(page.getByRole("button", {name:"Voir les visuels à vérifier (1)"})).toBeVisible();
});


test("la vue liste propose deux ou trois colonnes et reste utilisable sur petit écran", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 900 });
  await mountDeck(page, Array.from({ length: 6 }, (_, i) => entry(i, `Card ${i}`, 300)));
  await page.getByRole("button", { name: "Liste", exact: true }).click();
  const group = page.getByRole("group", { name: "Colonnes de la liste" });
  const list = page.locator(".deck-cards.list").first();
  await expect(group.getByRole("button", { name: "2 colonnes" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => list.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(2);
  await group.getByRole("button", { name: "3 colonnes" }).click();
  await expect.poll(() => list.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(3);
  await expect(page.getByRole("button", { name: "Choisir l’édition de Card 0", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => list.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(1);
  await page.setViewportSize({ width: 1800, height: 900 });
  await expect.poll(() => list.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(3);
});
