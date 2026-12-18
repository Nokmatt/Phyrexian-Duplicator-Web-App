import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";

// A small in-memory server: every change to the deck goes through the same routes as the real API.
const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=", "base64");
type Card = { id: string; name: string; lang: string; set: string; set_name: string; collector_number: string; type_line: string; full_art?: boolean; finishes?: string[] };
type Image = { asset_id: string; dpi: number; width_px: number; height_px: number; face_index: number };
type Copy = { printing_id: string; face_mode: string };
type Entry = {
  index: number; name: string; board: string; quantity: number; selected: Card | null; candidates: Card[];
  selected_images: Image[]; copy_selections: Copy[]; images_by_printing: Record<string, Image[]>;
};
type Call = { method: string; path: string; body: unknown };

const image = (id: string, dpi: number): Image => ({ asset_id: `${id}-image`, dpi, width_px: Math.round(dpi * 2.5), height_px: Math.round(dpi * 3.5), face_index: 0 });
const card = (id: string, name: string, set: string, lang = "fr"): Card =>
  ({ id, name, lang, set: set.toLowerCase(), set_name: `Extension ${set}`, collector_number: "1", type_line: "Creature" });
/** ``known`` gives the DPI of the printings measured by the preparation; the others are measured on demand. */
function entry(index: number, name: string, candidates: Card[], known: Record<string, number>, quantity = 1): Entry {
  const first = candidates[0];
  return {
    index, name, board: "mainboard", quantity, selected: first, candidates,
    selected_images: known[first.id] ? [image(first.id, known[first.id])] : [],
    copy_selections: Array.from({ length: quantity }, () => ({ printing_id: first.id, face_mode: "both" })),
    images_by_printing: Object.fromEntries(Object.entries(known).map(([id, dpi]) => [id, [image(id, dpi)]])),
  };
}

type Options = {
  /** DPI returned when a printing is measured on demand (300 otherwise). */
  measure?: Record<string, number>;
  /** Holds the measure of a printing until the promise resolves. */
  hold?: (id: string) => Promise<void> | undefined;
  /** Refuses every edition change with this message. */
  refuse?: string;
};
async function serve(page: Page, entries: Entry[], { measure = {}, hold, refuse }: Options = {}) {
  const calls: Call[] = [];
  const job = () => ({ job_id: "prep", status: "complete", stage: "Terminé", completed: entries.length, total: entries.length, entries, problems: [], cancellation_requested: false, elapsed_seconds: 12 });
  const select = (target: Entry, choices: Copy[]) => {
    target.copy_selections = choices;
    target.selected = target.candidates.find(item => item.id === choices[0]?.printing_id) ?? null;
    target.selected_images = target.selected ? target.images_by_printing[target.selected.id] ?? [] : [];
  };
  await page.route("**/api/preparations", route => route.fulfill({ status: 202, json: { job_id: "prep" } }));
  await page.route("**/api/preparations/prep", route => route.fulfill({ json: job() }));
  await page.route("**/api/preparations/prep/**", async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/preparations/prep", "");
    if (path.startsWith("/images/")) return route.fulfill({ status: 200, contentType: "image/png", body: pixel });
    let body: unknown = null;
    try { body = request.postDataJSON(); } catch { body = null; }
    const at = (index: string) => entries.find(item => item.index === Number(index))!;
    let match = path.match(/^\/entries\/(\d+)$/);
    if (match && request.method() === "PATCH") {
      calls.push({ method: "PATCH", path, body });
      const target = at(match[1]); const quantity = (body as { quantity: number }).quantity;
      const fill = target.copy_selections[0] ?? { printing_id: target.candidates[0].id, face_mode: "both" };
      target.copy_selections = Array.from({ length: quantity }, (_, position) => target.copy_selections[position] ?? fill);
      target.quantity = quantity;
      return route.fulfill({ json: job() });
    }
    match = path.match(/^\/entries\/(\d+)\/selections$/);
    if (match && request.method() === "PUT") {
      calls.push({ method: "PUT", path, body });
      if (refuse) return route.fulfill({ status: 500, json: { detail: refuse } });
      select(at(match[1]), body as Copy[]);
      return route.fulfill({ json: job() });
    }
    if (path === "/selections" && request.method() === "POST") {
      calls.push({ method: "POST", path, body });
      const changes = (body as { entries: { index: number; choices: Copy[] }[] }).entries;
      for (const change of changes) select(at(String(change.index)), change.choices);
      return route.fulfill({ json: { job: job(), applied: changes.length, failed: [] } });
    }
    match = path.match(/^\/entries\/(\d+)\/printings\/([^/]+)\/images$/);
    if (match && request.method() === "POST") {
      const id = decodeURIComponent(match[2]);
      calls.push({ method: "POST", path, body: null });
      await hold?.(id);
      const images = [image(id, measure[id] ?? 300)];
      at(match[1]).images_by_printing[id] = images;
      return route.fulfill({ json: { printing_id: id, images } });
    }
    return route.fallback();
  });
  await page.goto("/");
  await page.getByLabel("Decklist", { exact: true }).fill(entries.map(item => `${item.quantity} ${item.name}`).join("\n"));
  await page.getByRole("button", { name: /Préparer les visuels/ }).click();
  await expect(page.getByText("Préparation terminée.")).toBeVisible();
  return calls;
}

test("les flèches d’une tuile passent à l’édition suivante permise par les filtres", async ({ page }) => {
  const printings = [card("m10", "Forest", "M10"), card("2xm-en", "Forest", "2XM", "en"), card("cmm", "Forest", "CMM")];
  const calls = await serve(page, [entry(0, "Forest", printings, { m10: 300, "2xm-en": 300, cmm: 300 })]);
  await expect(page.getByRole("button", { name: "Édition précédente de Forest" })).toBeDisabled();
  await page.getByRole("button", { name: "Édition suivante de Forest" }).click();
  await expect(page.locator("#deck-card-0")).toContainText("Extension 2XM #1 · EN");
  expect(calls.at(-1)).toEqual({ method: "PUT", path: "/entries/0/selections", body: [{ printing_id: "2xm-en", face_mode: "both" }] });
  // Without English editions, the next one skips straight to the French printing.
  await page.getByRole("button", { name: "Édition précédente de Forest" }).click();
  await page.getByRole("button", { name: /^Filtres/ }).click();
  await page.locator(".deck-filter-panel").getByLabel("EN", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Édition suivante de Forest" }).click();
  await expect(page.locator("#deck-card-0")).toContainText("Extension CMM #1 · FR");
  expect(calls.at(-1)?.body).toEqual([{ printing_id: "cmm", face_mode: "both" }]);
});

test("la quantité se règle sur la tuile et zéro passe par la confirmation de retrait", async ({ page }) => {
  const calls = await serve(page, [entry(0, "Island", [card("isl", "Island", "M10")], { isl: 300 }, 2), entry(1, "Plains", [card("pln", "Plains", "M10")], { pln: 300 })]);
  await expect(page.locator(".deck-summary")).toHaveText("3 cartes hors tokens · 3 avec tokens · 2 cartes différentes");
  await page.getByRole("button", { name: "Ajouter un exemplaire de Island" }).click();
  await expect(page.getByLabel("Nombre d’exemplaires de Island")).toHaveValue("3");
  expect(calls.at(-1)).toEqual({ method: "PATCH", path: "/entries/0", body: { quantity: 3 } });

  const count = page.getByLabel("Nombre d’exemplaires de Island");
  await count.fill("0"); await count.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Retirer des exemplaires" });
  await expect(dialog.getByLabel("Combien d’exemplaires de « Island » retirer (1 à 3) ?")).toHaveValue("3");
  await dialog.getByRole("button", { name: "Retirer de l’impression" }).click();
  await expect(dialog).toBeHidden();
  expect(calls.at(-1)).toEqual({ method: "PATCH", path: "/entries/0", body: { quantity: 0 } });
  await expect(page.locator(".deck-summary")).toHaveText("1 carte hors tokens · 1 avec tokens · 1 carte différente");

  // The removed card keeps its editions and can come back.
  await page.getByText("Cartes retirées de l’impression (1)").click();
  await page.getByRole("button", { name: "Réajouter Island" }).click();
  await expect(page.getByLabel("Nombre d’exemplaires de Island")).toHaveValue("1");
  expect(calls.at(-1)).toEqual({ method: "PATCH", path: "/entries/0", body: { quantity: 1 } });
});

test("le retrait partiel garde les premiers exemplaires", async ({ page }) => {
  const calls = await serve(page, [entry(0, "Island", [card("isl", "Island", "M10")], { isl: 300 }, 4)]);
  await page.getByRole("button", { name: "Retirer Island de l’impression" }).click();
  const dialog = page.getByRole("dialog", { name: "Retirer des exemplaires" });
  const count = dialog.getByLabel(/Combien d’exemplaires/);
  await expect(count).toBeFocused();
  await count.fill("3");
  await dialog.getByRole("button", { name: "Retirer 3 exemplaires" }).click();
  expect(calls.at(-1)).toEqual({ method: "PATCH", path: "/entries/0", body: { quantity: 1 } });
  await expect(page.getByLabel("Nombre d’exemplaires de Island")).toHaveValue("1");
  await expect(page.getByRole("button", { name: "Retirer Island de l’impression" })).toBeFocused();
});

test("la fenêtre d’édition enchaîne les cartes puis mène à l’impression", async ({ page }) => {
  const alpha = [card("a1", "Alpha", "M10"), card("a2", "Alpha", "CMM")];
  const beta = [card("b1", "Beta", "M10"), card("b2", "Beta", "CMM")];
  const calls = await serve(page, [entry(0, "Alpha", alpha, { a1: 300, a2: 300 }), entry(1, "Beta", beta, { b1: 300, b2: 300 })]);
  await page.getByRole("button", { name: "Choisir l’édition de Alpha", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Choisir l’édition — Alpha" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Carte précédente" })).toBeDisabled();

  await dialog.locator('[data-printing-id="a2"]').click();
  await dialog.getByRole("button", { name: /Appliquer et passer à la carte suivante/ }).click();
  await expect(dialog.getByRole("heading", { name: "Choisir l’édition — Beta" })).toBeVisible();
  expect(calls.at(-1)).toEqual({ method: "PUT", path: "/entries/0/selections", body: [{ printing_id: "a2", face_mode: "both" }] });

  // Back to the previous card without a change: nothing is sent.
  const sent = calls.length;
  await dialog.getByRole("button", { name: "Carte précédente" }).click();
  await expect(dialog.getByRole("heading", { name: "Choisir l’édition — Alpha" })).toBeVisible();
  await expect(dialog.locator('[data-printing-id="a2"]')).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+Enter");
  await expect(dialog.getByRole("heading", { name: "Choisir l’édition — Beta" })).toBeVisible();
  expect(calls.length).toBe(sent);

  // The last card offers the print step instead of a next card; Enter applies the choice.
  await expect(dialog.getByRole("button", { name: /Appliquer et passer à la carte suivante/ })).toHaveCount(0);
  await dialog.locator('[data-printing-id="b2"]').click();
  await dialog.getByRole("button", { name: "Appliquer et passer à l’impression" }).click();
  await expect(page.getByRole("heading", { name: "Préparer l’impression" })).toBeVisible();
  expect(calls.at(-1)).toEqual({ method: "PUT", path: "/entries/1/selections", body: [{ printing_id: "b2", face_mode: "both" }] });
});

test("Entrée applique le choix et Échap ferme sans rien envoyer", async ({ page }) => {
  const calls = await serve(page, [entry(0, "Alpha", [card("a1", "Alpha", "M10"), card("a2", "Alpha", "CMM")], { a1: 300, a2: 300 })]);
  const open = page.getByRole("button", { name: "Choisir l’édition de Alpha", exact: true });
  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator('[data-printing-id="a1"]')).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(dialog.locator('[data-printing-id="a2"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  expect(calls).toEqual([]);

  await open.click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  expect(calls).toEqual([{ method: "PUT", path: "/entries/0/selections", body: [{ printing_id: "a2", face_mode: "both" }] }]);
});

test("une extension s’applique à tout le deck puis s’annule", async ({ page }) => {
  const calls = await serve(page, [
    entry(0, "Alpha", [card("a1", "Alpha", "M10"), card("a2", "Alpha", "CMM")], { a1: 300, a2: 300 }),
    entry(1, "Beta", [card("b1", "Beta", "M10"), card("b2", "Beta", "CMM")], { b1: 300, b2: 300 }, 2),
    entry(2, "Gamma", [card("g1", "Gamma", "M10")], { g1: 300 }),
  ]);
  await page.getByRole("button", { name: /^Filtres/ }).click();
  await page.locator(".deck-filter-panel").getByLabel("Extension").selectOption({ label: "Extension CMM (CMM) · FR" });
  await expect(page.locator(".deck-filter-summary")).toHaveCount(0);
  await page.getByRole("button", { name: "Appliquer à tout le deck" }).click();
  await expect(page.locator(".deck-notice")).toContainText("Extension CMM (CMM) · FR appliquée à 2 cartes. 1 carte n’existe pas dans cette extension.");
  expect(calls.at(-1)).toEqual({ method: "POST", path: "/selections", body: { entries: [
    { index: 0, choices: [{ printing_id: "a2", face_mode: "both" }] },
    { index: 1, choices: [{ printing_id: "b2", face_mode: "both" }, { printing_id: "b2", face_mode: "both" }] },
  ] } });
  await expect(page.locator("#deck-card-1")).toContainText("Extension CMM #1 · FR");

  await page.locator(".deck-notice").getByRole("button", { name: "Annuler" }).click();
  await expect(page.locator(".deck-notice")).toContainText("Les éditions précédentes sont rétablies.");
  expect(calls.at(-1)).toEqual({ method: "POST", path: "/selections", body: { entries: [
    { index: 0, choices: [{ printing_id: "a1", face_mode: "both" }] },
    { index: 1, choices: [{ printing_id: "b1", face_mode: "both" }, { printing_id: "b1", face_mode: "both" }] },
  ] } });
  await expect(page.locator("#deck-card-1")).toContainText("Extension M10 #1 · FR");
});

test("la qualité mesure les variantes et ne remplace que les exemplaires trop faibles", async ({ page }) => {
  const printings = [card("low", "Rhystic Study", "PCY"), card("ok", "Rhystic Study", "2XM", "en"), card("best", "Rhystic Study", "JMP")];
  const study = entry(0, "Rhystic Study", printings, { low: 120, ok: 250 }, 2);
  study.copy_selections = [{ printing_id: "low", face_mode: "both" }, { printing_id: "ok", face_mode: "both" }];
  const calls = await serve(page, [study], { measure: { best: 310 } });
  await expect(page.locator("#deck-card-0 .dpi-capsule")).toHaveText(/120 DPI/);
  await page.getByRole("button", { name: /Détails de la résolution/ }).click();
  await page.getByRole("button", { name: "Mesurer les variantes" }).click();
  await expect(page.locator(".quality-table")).toContainText("310 DPI · Extension JMP #1 · FR");
  await expect(page.locator(".quality-variant-note")).toHaveText("+190 DPI · Scryfall · toutes les éditions mesurées");
  expect(calls.filter(call => call.path.includes("/printings/")).map(call => call.path)).toEqual(["/entries/0/printings/best/images"]);
  await page.getByRole("button", { name: "Utiliser cette variante" }).click();
  await expect(page.getByText("Résolution des visuels sélectionnés vérifiée.")).toBeVisible();
  await expect(page.locator("#deck-card-0")).toContainText("Éditions par exemplaire (2)");
  expect(calls.at(-1)).toEqual({ method: "PUT", path: "/entries/0/selections", body: [
    { printing_id: "best", face_mode: "both" }, { printing_id: "ok", face_mode: "both" },
  ] });
});

test("la progression affiche le temps, les phases et replie les paramètres", async ({ page }) => {
  const cards = [card("a1", "Alpha", "M10")];
  const done = entry(0, "Alpha", cards, { a1: 300 });
  const snapshots = [
    { status: "running", stage: "Recherche des cartes", completed: 0, total: 2, entries: [], elapsed_seconds: 1 },
    { status: "running", stage: "Téléchargement des visuels", completed: 1, total: 2, entries: [], elapsed_seconds: 2 },
    { status: "complete", stage: "Terminé", completed: 2, total: 2, entries: [done], elapsed_seconds: 125 },
  ];
  let served = 0;
  await page.route("**/api/preparations", route => route.fulfill({ status: 202, json: { job_id: "timed" } }));
  await page.route("**/api/preparations/timed", route => {
    const next = snapshots[Math.min(served++, snapshots.length - 1)];
    return route.fulfill({ json: { job_id: "timed", problems: [], cancellation_requested: false, ...next } });
  });
  await page.route("**/api/preparations/timed/images/**", route => route.fulfill({ status: 200, contentType: "image/png", body: pixel }));
  await page.goto("/");
  await page.getByLabel("Decklist", { exact: true }).fill("1 Alpha\n1 Beta");
  await page.getByRole("button", { name: /Préparer les visuels/ }).click();

  const progress = page.getByRole("region", { name: "Progression" });
  await expect(progress.getByText(/^Temps écoulé \d+ min \d\d s$/)).toBeVisible();
  await expect(progress.getByText("Durée totale 2 min 05 s")).toBeVisible();
  await expect(progress.getByText("Préparation terminée.")).toBeVisible();
  await progress.getByText("Journal de préparation").click();
  const phases = progress.locator(".progress-journal li");
  await expect(phases.filter({ hasText: "Recherche des cartes" })).toHaveCount(1);
  await expect(phases.filter({ hasText: "Téléchargement des visuels · 1 / 2" })).toHaveCount(1);

  // The settings fold into one line once the deck is prepared, and open again on demand.
  await expect(page.getByText("Prochaine préparation : Decklist · 2 lignes · FR + EN · tokens inclus")).toBeVisible();
  const toggle = page.getByRole("button", { name: "Afficher les paramètres" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(page.getByRole("button", { name: "Masquer les paramètres" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("Decklist", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Préparer un nouveau deck" })).toBeVisible();
});

test("seuls les nombres de cartes par ligne qui tiennent sont proposés", async ({ page }) => {
  await serve(page, [entry(0, "Alpha", [card("a1", "Alpha", "M10")], { a1: 300 })]);
  await expect(page.getByRole("button", { name: "3 cartes par ligne" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("group", { name: "Cartes par ligne" })).toHaveCount(0);
  // The tile keeps its actions on one line on a phone.
  const actions = page.locator("#deck-card-0 .deck-actions");
  await expect.poll(async () => (await actions.boundingBox())?.height ?? 0).toBeLessThan(40);
});

test("un échec d’application garde la fenêtre et les choix", async ({ page }) => {
  const alpha = [card("a1", "Alpha", "M10"), card("a2", "Alpha", "CMM")];
  const calls = await serve(page, [entry(0, "Alpha", alpha, { a1: 300, a2: 300 }), entry(1, "Beta", [card("b1", "Beta", "M10")], { b1: 300 })],
    { refuse: "Serveur indisponible." });
  await page.getByRole("button", { name: "Choisir l’édition de Alpha", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[data-printing-id="a2"]').click();
  await dialog.getByRole("button", { name: /Appliquer et passer à la carte suivante/ }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Serveur indisponible.");
  await expect(dialog.getByRole("heading", { name: "Choisir l’édition — Alpha" })).toBeVisible();
  await expect(dialog.locator('[data-printing-id="a2"]')).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Appliquer les choix" }).click();
  await expect(dialog).toBeVisible();
  expect(calls.filter(call => call.method === "PUT")).toHaveLength(2);
  await expect(page.locator("#deck-card-0")).toContainText("Extension M10 #1 · FR");
});

test("les filtres d’éditions se combinent comme sur le bureau et l’aléatoire vise un ou tous les exemplaires", async ({ page }) => {
  const plains = [
    card("p1", "Plains", "M10"), { ...card("p2", "Plains", "M10", "en"), full_art: true }, { ...card("p3", "Plains", "ZEN"), finishes: ["foil"] },
    card("p4", "Plains", "ZEN", "de"), card("p5", "Plains", "M10"),
  ];
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  const calls = await serve(page, [entry(0, "Plains", plains, { p1: 300, p2: 150, p4: 300, p5: 300 }, 2)],
    { hold: id => id === "p3" ? held : undefined });
  await page.getByRole("button", { name: "Choisir l’édition de Plains", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const count = dialog.locator(".edition-summary p");
  await expect(count).toHaveText("5 éditions disponibles");
  // A measure in progress is shown as such, never as a value.
  await expect(dialog.locator('[data-printing-id="p3"] .dpi-capsule')).toHaveText("Mesure…");
  release();
  await expect(dialog.locator('[data-printing-id="p3"] .dpi-capsule')).toHaveText("300 DPI");
  // One extension per set and language, without duplicates.
  await expect(dialog.getByLabel("Extension").locator("option")).toHaveText([
    "Toutes les extensions", "Extension M10 (M10) · EN", "Extension M10 (M10) · FR", "Extension ZEN (ZEN) · DE", "Extension ZEN (ZEN) · FR",
  ]);

  await dialog.getByLabel("EN", { exact: true }).uncheck();
  await expect(count).toHaveText("4 éditions disponibles");
  await dialog.getByLabel("FR", { exact: true }).uncheck();
  await expect(count).toHaveText("5 éditions disponibles");
  await dialog.getByLabel("FR", { exact: true }).check(); await dialog.getByLabel("EN", { exact: true }).check();
  await dialog.getByLabel("Full art").check();
  await expect(count).toHaveText("1 édition disponible");
  await dialog.getByLabel("Foil").check();
  await expect(count).toHaveText("2 éditions disponibles");
  await dialog.getByLabel("200 DPI ou plus").check();
  await expect(count).toHaveText("1 édition disponible");
  await expect(dialog.locator('[data-printing-id="p3"]')).toBeVisible();
  // The DPI filter would hide every full art edition: it is ignored.
  await dialog.getByLabel("Foil").uncheck();
  await expect(dialog.locator('[data-printing-id="p2"]')).toBeVisible();
  await expect(count).toHaveText("1 édition disponible");

  const copies = dialog.getByRole("navigation", { name: "Exemplaires" }).getByRole("button");
  await dialog.getByRole("button", { name: "Aléatoire", exact: true }).click();
  await expect(copies.nth(0)).toContainText("M10 #1 · EN");
  await expect(copies.nth(1)).toContainText("M10 #1 · FR");
  await dialog.getByRole("button", { name: "Aléatoire pour tous" }).click();
  await expect(copies.nth(1)).toContainText("M10 #1 · EN");
  await dialog.getByRole("button", { name: "Appliquer les choix" }).click();
  await expect(dialog).toBeHidden();
  expect(calls.at(-1)).toEqual({ method: "PUT", path: "/entries/0/selections", body: [
    { printing_id: "p2", face_mode: "both" }, { printing_id: "p2", face_mode: "both" },
  ] });
});

test("une préparation arrêtée reprend la même liste", async ({ page }) => {
  const bodies: unknown[] = [];
  await page.route("**/api/preparations", route => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 202, json: { job_id: bodies.length === 1 ? "first" : "second" } });
  });
  const base = { problems: [], cancellation_requested: false, entries: [], completed: 0, total: 1 };
  await page.route("**/api/preparations/first", route => route.fulfill({ json: { ...base, job_id: "first", status: "cancelled", stage: "Arrêté" } }));
  await page.route("**/api/preparations/second", route => route.fulfill({ json: { ...base, job_id: "second", status: "complete", stage: "Terminé",
    completed: 1, entries: [entry(0, "Alpha", [card("a1", "Alpha", "M10")], { a1: 300 })] } }));
  await page.route("**/api/preparations/second/images/**", route => route.fulfill({ status: 200, contentType: "image/png", body: pixel }));
  await page.goto("/");
  await page.getByLabel("Decklist", { exact: true }).fill("1 Alpha");
  await page.getByRole("button", { name: /Préparer les visuels/ }).click();
  await expect(page.getByText("Préparation arrêtée.")).toBeVisible();
  await page.getByRole("button", { name: "Reprendre la préparation" }).click();
  await expect(page.getByText("Préparation terminée.")).toBeVisible();
  expect(bodies).toEqual([
    { kind: "text", source: "1 Alpha", languages: ["fr", "en"], include_tokens: true },
    { kind: "text", source: "1 Alpha", languages: ["fr", "en"], include_tokens: true, resume_from: "first" },
  ]);
  await expect(page.getByRole("button", { name: "Reprendre la préparation" })).toHaveCount(0);
});

test("la liste agrandit le visuel au survol, sauf si l’option est décochée", async ({ page }) => {
  await serve(page, [entry(0, "Alpha", [card("a1", "Alpha", "M10")], { a1: 300 })]);
  await page.getByRole("button", { name: "Liste", exact: true }).click();
  const picture = page.getByRole("button", { name: "Choisir l’édition de Alpha", exact: true });
  await picture.hover();
  await expect(page.locator(".deck-zoom img")).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(page.locator(".deck-zoom")).toHaveCount(0);
  await page.getByLabel("Agrandir au survol").uncheck();
  await picture.hover();
  await expect(page.locator(".deck-zoom")).toHaveCount(0);
});

test("validation : seul le sixième exemplaire d’un terrain à 2 100 éditions change, puis le token mène à l’impression", async ({ page }) => {
  const land = (i: number) => ({ ...card(`plains-${i}`, "Plains", `S${i}`, i % 3 === 2 ? "en" : "fr"), type_line: "Basic Land — Plains" });
  const editions = Array.from({ length: 2100 }, (_, i) => land(i));
  const first = ["plains-0", "plains-1", "plains-3", "plains-4", "plains-6"];
  const plains = entry(1, "Plains", editions, Object.fromEntries([...first, "plains-7"].map(id => [id, 300])), 6);
  plains.copy_selections = [...first, "plains-7"].map(id => ({ printing_id: id, face_mode: "both" }));
  const token = entry(2, "Soldier", [card("tok1", "Soldier", "TM10"), card("tok2", "Soldier", "TCMM")].map(item => ({ ...item, type_line: "Token Creature — Soldier" })),
    { tok1: 300, tok2: 300 });
  token.board = "tokens";
  const calls = await serve(page, [entry(0, "Alpha", [card("a1", "Alpha", "M10")], { a1: 300 }), plains, token]);

  await page.getByRole("button", { name: "Choisir l’édition de Plains", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const copies = dialog.getByRole("navigation", { name: "Exemplaires" }).getByRole("button");
  await copies.nth(5).click();
  await dialog.getByLabel("EN", { exact: true }).uncheck();
  await expect(dialog.locator(".edition-summary p")).toHaveText(/^1\s400 éditions disponibles$/);
  await dialog.locator(".edition-paging").getByRole("button", { name: "Suivant" }).click();
  await dialog.locator('[data-printing-id="plains-45"]').click();
  await expect(copies.nth(5)).toContainText("S45 #1 · FR");
  await dialog.getByRole("button", { name: /Appliquer et passer à la carte suivante/ }).click();
  await expect(dialog.getByRole("heading", { name: "Choisir l’édition — Soldier" })).toBeVisible();
  expect(calls.filter(call => call.method === "PUT")).toEqual([{ method: "PUT", path: "/entries/1/selections",
    body: [...first, "plains-45"].map(id => ({ printing_id: id, face_mode: "both" })) }]);

  // Back to the land: the five first copies kept their own editions.
  await dialog.getByRole("button", { name: "Carte précédente" }).click();
  await expect(dialog.getByRole("heading", { name: "Éditions par exemplaire — Plains" })).toBeVisible();
  await expect(copies).toHaveText(["S0 #1 · FR", "S1 #1 · FR", "S3 #1 · FR", "S4 #1 · FR", "S6 #1 · FR", "S45 #1 · FR"].map(text => new RegExp(text)));
  await page.keyboard.press("Control+Enter");
  await dialog.locator('[data-printing-id="tok2"]').click();
  await dialog.getByRole("button", { name: "Appliquer et passer à l’impression" }).click();
  await expect(page.getByRole("heading", { name: "Préparer l’impression" })).toBeVisible();
  expect(calls.filter(call => call.method === "PUT").map(call => call.path)).toEqual(["/entries/1/selections", "/entries/2/selections"]);
  expect(calls.filter(call => call.method === "PATCH")).toEqual([]);
  expect(plains.quantity).toBe(6);
});


test("sixième Île : extension locale, annulation puis réouverture", async ({ page }) => {
  const island = entry(0, "Island", [card("a", "Island", "M10"), card("b", "Island", "LTR")],
    {a: 297, b: 300}, 6);
  const calls = await serve(page, [island]);
  const open = page.getByRole("button", {name: "Choisir l’édition de Island", exact: true});
  const dialog = page.getByRole("dialog");
  const copies = dialog.getByRole("navigation", {name: "Exemplaires"}).getByRole("button");
  for (const action of ["Annuler", "Appliquer les choix"]) {
    await open.click();
    await expect(copies).toHaveCount(6);
    await expect(copies.last()).toContainText("M10");
    await copies.last().click();
    await dialog.getByLabel("Extension", {exact: true}).selectOption("ltr|fr");
    await expect(copies.last()).toContainText("LTR");
    await expect(copies.filter({hasText: "M10"})).toHaveCount(5);
    await dialog.getByRole("button", {name: action, exact: true}).click();
    await expect(dialog).toBeHidden();
    if (action === "Annuler") expect(calls.filter(c => c.method === "PUT")).toHaveLength(0);
  }
  expect(island.copy_selections.map(c => c.printing_id)).toEqual(["a","a","a","a","a","b"]);
  await open.click();
  await expect(copies.last()).toContainText("LTR");
  await expect(copies.last()).toContainText("300 DPI");
});

test("enregistrer un deck sans commandant demande une couverture", async ({page}) => {
  await serve(page, [entry(0, "Island", [card("a", "Island", "M10")], {a: 300})]);
  await page.getByRole("button", {name: "Enregistrer le deck"}).click();
  const cover = page.getByLabel("Visuel de couverture");
  await page.getByRole("button", {name: "Enregistrer", exact: true}).click();
  await expect(cover).toBeFocused();
  await cover.selectOption({label: "Island"});
  await expect(cover).toHaveValue("a-image");
});

for (const width of [1440, 390]) test(`liste compacte à ${width}px : survol, édition et quantité`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const name = "Sauron, Lord of the Rings";
  const first = card("one", name, "Commander Legends: Battle for Baldur’s Gate");
  Object.assign(first, {mana_cost: "{5}{U}{B}{R}"});
  await serve(page, [entry(0, name, [first, card("two", name, "LTC")], {one: 160, two: 300}, 2)]);
  await page.getByRole("button", {name:"Liste", exact:true}).click();
  const row = page.locator(".deck-card.is-row");
  for (const count of width === 1440 ? [2, 3] : [1]) {
    if (count > 1) await page.getByRole("button", {name:`${count} colonnes`}).click();
    await expect(row.locator(".deck-row-alert")).toBeVisible();
    const box = await row.evaluate(el => ({height: el.clientHeight + 1, overflow: el.scrollWidth - el.clientWidth}));
    console.log(`Liste ${width}px, ${count} colonnes : ${box.height}px`);
    expect(box.height).toBeLessThanOrEqual(count === 1 ? 84 : 52);
    expect(box.overflow).toBeLessThanOrEqual(1);
  }
  const title = row.getByRole("button", {name:/^Sauron/});
  await title.hover();
  await expect(page.locator(".deck-zoom")).toBeVisible();
  const next = row.getByRole("button", {name:/Édition suivante/});
  await next.hover();
  await expect(page.locator(".deck-zoom")).toHaveCount(0);
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/entries/0/selections", async route => { await paused; await route.fallback(); });
  await next.click();
  await expect(row.getByText("Mise à jour…")).toBeVisible();
  await expect(next).toBeDisabled();
  release();
  await expect(title).toContainText("Extension LTC");
  await expect(row.locator(".deck-row-alert")).toHaveCount(0);
  await row.getByRole("button", {name:/Ajouter un exemplaire/}).click();
  await expect(row.getByRole("spinbutton")).toHaveValue("3");
  await title.click();
  await expect(page.getByRole("dialog")).toContainText("3 exemplaires");
  await page.keyboard.press("Escape");
  await expect(title).toBeFocused();
  await row.getByRole("button", {name:/de l’impression/}).click();
  await expect(page.getByRole("dialog", {name:"Retirer des exemplaires"})).toBeVisible();
});

test("les onglets gardent le deck et la navigation clavier", async ({ page }) => {
  await page.route("**/api/decks", route => route.fulfill({ json: [] }));
  await serve(page, [entry(0, "Island", [card("a", "Island", "M10")], { a: 300 })]);
  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveText(["Préparation", "Impression", "Gestion des decks"]);
  await tabs.nth(0).press("ArrowRight");
  await expect(page.getByRole("tabpanel", { name: "Impression" })).toBeVisible();
  await page.getByLabel("Nom du fichier PDF").fill("Mon deck.pdf");
  await tabs.nth(1).press("End");
  await expect(page.getByRole("tabpanel", { name: "Gestion des decks" })).toBeVisible();
  await tabs.nth(2).press("ArrowLeft");
  await expect(page.getByLabel("Nom du fichier PDF")).toHaveValue("Mon deck.pdf");
  await tabs.nth(1).press("Home");
  await expect(page.getByRole("button", { name: "Choisir l’édition de Island", exact: true })).toBeVisible();
});

test("appliquer à tous reprend l’exemplaire actif, permet l’annulation et ne touche pas aux autres cartes", async ({page}) => {
  const calls = await serve(page, [
    entry(0, "Island", [card("a", "Island", "M10"), card("b", "Island", "LTR")], {a: 300, b: 297}, 3),
    entry(1, "Forest", [card("c", "Forest", "M10")], { c: 300 }),
  ]);
  const dialog = page.getByRole("dialog");
  const copies = dialog.getByRole("navigation", {name: "Exemplaires"}).getByRole("button");
  for (const confirm of [false, true]) {
    await page.getByRole("button", {name: "Choisir l’édition de Island", exact: true}).click();
    await expect(copies.first()).toContainText("M10");
    await copies.nth(2).click();
    await dialog.locator('[data-printing-id="b"]').click();
    await dialog.getByRole("button", {name: "Appliquer à tous", exact: true}).click();
    await expect(copies).toHaveText([/LTR/, /LTR/, /LTR/]);
    await expect(copies.nth(2)).toHaveAttribute("aria-pressed", "true");
    await dialog.getByRole("button", { name: confirm ? "Appliquer les choix" : "Annuler", exact: true }).click();
    await expect(dialog).toBeHidden();
  }
  expect(calls.filter(call => call.method === "PUT")).toEqual([{ method: "PUT", path: "/entries/0/selections",
    body: Array(3).fill({ printing_id: "b", face_mode: "both" }) }]);
});

for (const mobile of [false, true]) test(`aperçu original agrandi et taille réelle (${mobile ? "mobile" : "bureau"})`, async ({page}) => {
  await page.setViewportSize(mobile ? {width: 390, height: 844} : {width: 1500, height: 960});
  await serve(page, [entry(0, "Island", [card("a", "Island", "M10")], {a: 300})]);
  await page.route("**/images/a-image", route => route.fulfill({ contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="750" height="1050"><rect width="750" height="1050"/></svg>' }));
  await page.getByRole("button", {name: "Choisir l’édition de Island", exact: true}).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", {name: "Appliquer à tous"})).toHaveCount(0);
  const image = dialog.locator(".edition-preview img");
  await expect(image).toBeVisible();
  const before = await image.evaluate(img => img.clientWidth);
  await dialog.getByRole("button", {name: "Agrandir l’aperçu"}).click();
  await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).currentSrc)).toMatch(/images\/a-image$/);
  await expect.poll(() => image.evaluate(img => img.clientWidth)).toBeGreaterThan(before);
  await dialog.getByRole("button", {name: "Afficher à 100 %"}).click();
  await expect(image).toHaveCSS("width", "750px");
  await expect(image).toHaveCSS("height", "1050px");
  await dialog.getByRole("button", {name: "Réduire l’aperçu"}).click();
  await expect(dialog).toHaveAttribute("data-zoom", "normal");
});
