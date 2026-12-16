import { test, expect } from "./fixtures";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=", "base64");

for (const width of [1440, 390]) {
  test(`suivi incrémental et consultation sans téléchargement des originaux (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const base = "**/api/preparations/stream";
    const catalogue = Array.from({ length: 2100 }, (_, i) => ({
      id: `card-${i}`, name: "Island", lang: "fr", type_line: "Land", set: `S${i}`,
      set_name: `Extension ${i}`, gallery_image: true, file_variant: "png",
      image_status: i === 1 ? "lowres" : "highres_scan",
    }));
    const images = (id: string) => [{ asset_id: id, width_px: 745, height_px: 1040, dpi: 297, face_index: 0 }];
    const entry = (index: number, printing = 0) => {
      const selected = catalogue[printing];
      return { index, name: index ? "Plains" : "Island", board: "mainboard", quantity: 1,
        selected, selected_images: images(selected.id), candidates: index ? [selected] : catalogue,
        copy_selections: [{ printing_id: selected.id, face_mode: "both" }], has_catalogue: true };
    };
    const cursors: string[] = [];
    const originals: string[] = [];
    const thumbs: string[] = [];
    let completed = false;
    await page.route("**/api/preparations", route => route.fulfill({ status: 202, json: { job_id: "stream" } }));
    await page.route(base, route => {
      const cursor = route.request().headers()["x-deck-since"];
      cursors.push(cursor);
      const first = cursor === "0";
      return route.fulfill({ json: { job_id: "stream", stage: "Préparation des cartes",
        status: completed ? "complete" : "running", completed: completed ? 2 : 1, total: 2,
        cursor: completed ? 2 : 1, published: completed ? 2 : 1, pending: completed ? [] : ["Plains"],
        counters: { gatherer: 1, batches: 1, scryfall: 1 }, cancellation_requested: false,
        entries: first ? [{ ...entry(0), candidates: [catalogue[0]], has_catalogue: false }] : [],
        problems: [{ code: "provider_incomplete", message: "Catalogue partiel", entry_name: "Island" }] } });
    });
    await page.route(base + "/index", route => route.fulfill({ json: [entry(0), entry(1)] }));
    await page.route(base + "/entries/0/candidates", route => route.fulfill({ json: catalogue }));
    await page.route(base + "/images/**", route => route.fulfill({ contentType: "image/png", body: png }));
    await page.route(base + "/entries/0/printings/*/thumbnail", route => {
      thumbs.push(route.request().url());
      return route.fulfill({ contentType: "image/png", body: png });
    });
    await page.route(base + "/entries/0/printings/*/images", route => {
      const id = route.request().url().split("/").at(-2)!;
      originals.push(id);
      return route.fulfill({ json: { images: images(id) } });
    });
    await page.route(base + "/entries/0/selections", route => {
      expect(route.request().headers()["x-deck-changes"]).toBe("1");
      expect(route.request().postDataJSON()[0].printing_id).toBe("card-1");
      return route.fulfill({ json: { job_id: "stream", changed: [0], entries: [entry(0, 1)] } });
    });
    await page.goto("/");
    await page.getByLabel("Decklist", { exact: true }).fill("Island\nPlains");
    await page.getByRole("button", { name: /Préparer les visuels/ }).click();
    await expect(page.getByLabel("Cartes en attente")).toContainText("Plains");
    await expect(page.locator(".progress-sources")).toContainText("Gatherer 1/2");
    // A real first image must be visible while the next cards are still pending.
    if (width > 1000) {
      const firstImage = page.locator('img[src*="/images/card-0/thumbnail"]').first();
      await expect(firstImage).toBeInViewport({ ratio: 0.25, timeout: 2500 });
    }
    completed = true;
    const card = page.getByRole("button", { name: "Choisir l’édition de Island", exact: true });
    await expect(card).toBeEnabled();
    expect(cursors).toContain("1");
    await card.click();
    const gallery = page.getByRole("dialog");
    const option = gallery.locator('[data-printing-id="card-1"]');
    await option.scrollIntoViewIfNeeded();
    await expect(option).toContainText("Faible définition");
    await expect(option).toContainText("DPI non mesuré");
    await expect.poll(() => thumbs.length).toBeGreaterThan(0);
    expect(originals).toEqual([]);
    await option.click();
    await expect.poll(() => originals).toContain("card-1");
    await gallery.getByRole("button", { name: "Appliquer les choix", exact: true }).click();
    await expect(gallery).not.toBeVisible();
    await expect(page.locator(".deck-card")).toHaveCount(2);
    await expect(page.locator(".deck-card").first()).toContainText("Extension 1");
  });
}
