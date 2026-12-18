import { expect, test } from "./fixtures";
import AxeBuilder from "@axe-core/playwright";

test("import, progression et cartes arrivent sans réseau fournisseur", async ({ page }) => {
  const job = { job_id: "abc", status: "complete", stage: "Terminé", completed: 1, total: 1, problems: [], cancellation_requested: false,
    entries: [{ index: 0, name: "Sol Ring", board: "mainboard", quantity: 1, candidates: [{ id: "one", name: "Sol Ring", lang: "en", set_name: "Test", type_line: "Artifact" }], selected: { id: "one", name: "Sol Ring", lang: "en", set_name: "Test", type_line: "Artifact" }, selected_images: [] }] };
  await page.route("**/api/preparations", route => route.fulfill({ status: 202, json: { job_id: "abc" } }));
  await page.route("**/api/preparations/abc", route => route.fulfill({ json: job }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Prépare ton deck" })).toBeVisible();
  await page.getByLabel("Decklist", { exact: true }).fill("1 Sol Ring");
  await page.getByRole("button", { name: /Préparer les visuels/ }).click();
  await expect(page.getByText("Préparation terminée.")).toBeVisible();
  await expect(page.getByText("Sol Ring").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Artefacts (1)" })).toBeVisible();
  await page.getByRole("button", { name: "Liste", exact: true }).click();
  await page.getByLabel("Rechercher une carte").fill("absente");
  await expect(page.getByText("Aucune carte ne correspond à cette recherche.")).toBeVisible();
  await page.getByLabel("Rechercher une carte").fill("");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("valide les langues et conserve la saisie", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Decklist", { exact: true }).fill("1 Island");
  await page.getByLabel("Français").uncheck();
  await page.getByLabel("Anglais").uncheck();
  await page.getByRole("button", { name: /Préparer les visuels/ }).click();
  await expect(page.getByRole("alert")).toContainText("au moins une langue");
  await expect(page.getByLabel("Decklist", { exact: true })).toHaveValue("1 Island");
});

test("la préparation reste utilisable sur un petit écran", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Prépare ton deck" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Préparer les visuels/ })).toBeVisible();
  const dimensions = await page.evaluate(() => ({ full: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(dimensions.full).toBeLessThanOrEqual(dimensions.viewport);
});

test("choisit une édition sans modifier les autres exemplaires", async ({ page }) => {
  const choices = [{printing_id:"one",face_mode:"both"},{printing_id:"one",face_mode:"both"}];
  const entry = { index:0, name:"Island", board:"mainboard", quantity:2, candidates:[{id:"one", name:"Island",lang:"en",set_name:"First"},{id:"two",name:"Island",lang:"en",set_name:"Second"}], selected:{id:"one",name:"Island",lang:"en",set_name:"First"}, selected_images:[], copy_selections:choices, images_by_printing:{} };
  const snapshot = {job_id:"abc",status:"complete",stage:"Terminé",completed:1,total:1,entries:[entry],problems:[],cancellation_requested:false};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"abc"}}));
  await page.route("**/api/preparations/abc", r => r.fulfill({json:snapshot}));
  await page.route("**/api/preparations/abc/entries/0/printings/*/images", r => r.fulfill({json:{images:[]}}));
  let saved: unknown;
  await page.route("**/api/preparations/abc/entries/0/selections", async route => { saved = route.request().postDataJSON(); await route.fulfill({json:snapshot}); });
  await page.goto("/"); await page.getByLabel("Decklist", {exact:true}).fill("2 Island");
  await page.getByRole("button", {name:/Préparer les visuels/}).click();
  await page.getByRole("button", {name:"Choisir l’édition",exact:true}).click();
  const dialog = page.getByRole("dialog"); await expect(dialog).toBeVisible();
  await dialog.getByRole("button", {name:/Second/}).click();
  await dialog.getByRole("button", {name:"Appliquer les choix"}).click();
  await expect(dialog).not.toBeVisible();
  expect(saved).toEqual([{printing_id:"two",face_mode:"both"},{printing_id:"one",face_mode:"both"}]);
});

test("la progression montre les cartes déjà prêtes et confirme une demande d’arrêt", async ({ page }) => {
  const entry = { index:0, name:"Island", board:"mainboard", quantity:1, candidates:[], selected:null, selected_images:[] };
  const running = {job_id:"progress", status:"running", stage:"Préparation des cartes", completed:1, total:3, entries:[entry], problems:[], cancellation_requested:false};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"progress"}}));
  await page.route("**/api/preparations/progress", r => r.fulfill({json:running}));
  await page.route("**/api/preparations/progress/cancel", r => r.fulfill({json:{...running,cancellation_requested:true}}));
  await page.goto("/"); await page.getByLabel("Decklist", {exact:true}).fill("Island");
  await page.getByRole("button", {name:/Préparer les visuels/}).click();
  await expect(page.getByText("Island").first()).toBeVisible();
  await expect(page.getByLabel("Progression de la préparation")).toHaveAttribute("value", "1");
  await page.getByRole("button", {name:"Arrêter",exact:true}).click();
  await expect(page.getByRole("button", {name:"Arrêt demandé…"})).toBeDisabled();
});

test("ajouter des cartes conserve le deck précédent si la préparation échoue", async ({ page }) => {
  const entry = { index:0, name:"Island", board:"mainboard", quantity:1, candidates:[], selected:null, selected_images:[] };
  const base = {job_id:"old", status:"complete", stage:"Terminé", completed:1, total:1, entries:[entry], problems:[], cancellation_requested:false};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"old"}}));
  await page.route("**/api/preparations/old", r => r.fulfill({json:base}));
  await page.route("**/api/preparations/old/additions", r => r.fulfill({status:202,json:{job_id:"new"}}));
  await page.route("**/api/preparations/new", r => r.fulfill({json:{...base,job_id:"new",status:"failed",stage:"Échec",entries:[]}}));
  await page.goto("/"); await page.getByLabel("Decklist", {exact:true}).fill("Island");
  await page.getByRole("button", {name:/Préparer les visuels/}).click();
  await expect(page.getByText("Préparation terminée.")).toBeVisible();
  await page.getByRole("button", {name:"+ Ajouter des cartes"}).click();
  await page.getByLabel("Cartes à ajouter").fill("Sol Ring");
  await page.getByRole("button", {name:"Préparer ces cartes"}).click();
  await expect(page.getByText("La préparation a échoué.")).toBeVisible();
  await page.getByRole("button", {name:"Reprendre le deck précédent"}).click();
  await expect(page.getByText("Island").first()).toBeVisible();
});

test("ajoute une carte personnalisée avec son visuel", async ({ page }) => {
  const entry = { index:0, name:"Island", board:"mainboard", quantity:1, candidates:[], selected:null, selected_images:[] };
  const job = {job_id:"custom", status:"complete", stage:"Terminé", completed:1, total:1, entries:[entry], problems:[], cancellation_requested:false};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"custom"}}));
  await page.route("**/api/preparations/custom", r => r.fulfill({json:job}));
  let requested = "";
  await page.route("**/api/preparations/custom/custom-entry?*", route => { requested = route.request().url(); return route.fulfill({status:201,json:{...job,entries:[entry,{...entry,index:1,name:"Ma création"}]}}); });
  await page.goto("/"); await page.getByLabel("Decklist", {exact:true}).fill("Island");
  await page.getByRole("button", {name:/Préparer les visuels/}).click();
  await expect(page.getByText("Préparation terminée.")).toBeVisible();
  await page.getByRole("button", {name:"+ Carte personnalisée"}).click();
  await page.getByLabel("Nom de la carte").fill("Ma création");
  await page.getByLabel("Type", {exact:true}).selectOption("Artefact");
  await page.getByLabel("Image personnalisée").setInputFiles({name:"carte.png",mimeType:"image/png",buffer:Buffer.from("image")});
  await page.getByRole("button", {name:"Ajouter la carte"}).click();
  await expect(page.getByText("Ma création").first()).toBeVisible();
  expect(new URL(requested).searchParams.get("card_type")).toBe("Artefact");
});

test("mode clair accessible au clavier sur petit écran", async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/");
  await page.getByRole("button", {name:/Mode clair/}).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", {name:/Mode sombre/})).toBeFocused();
  expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
});


test("un suivi lent ne se chevauche pas et ne réactive pas la commande d’arrêt", async ({ page }) => {
  const running = { job_id: "slow", status: "running", stage: "Chargement", completed: 0,
    total: 3, entries: [], problems: [], cancellation_requested: false };
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  await page.route("**/api/preparations", r => r.fulfill({ status: 202, json: { job_id: "slow" } }));
  await page.route("**/api/preparations/slow", async route => {
    const number = ++calls;
    if (number === 1) await blocked;
    await route.fulfill({ json: number === 1 ? running : { ...running, status: "cancelled", stage: "Arrêté", cancellation_requested: true } });
  });
  await page.route("**/api/preparations/slow/cancel", r => r.fulfill({ json: { ...running, cancellation_requested: true } }));
  await page.goto("/");
  await page.getByLabel("Decklist", { exact: true }).fill("Island");
  await page.getByRole("button", { name: /Préparer les visuels/ }).click();
  await expect.poll(() => calls).toBe(1);
  // Keep the response pending for longer than a full polling period.
  await page.waitForTimeout(1100);
  expect(calls).toBe(1);
  await page.getByRole("button", { name: "Arrêter", exact: true }).click();
  const stopping = page.getByRole("button", { name: "Arrêt demandé…" });
  await expect(stopping).toBeDisabled();
  const stale = page.waitForResponse("**/api/preparations/slow");
  release();
  await (await stale).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(stopping).toBeDisabled();
  await expect(page.getByRole("button", { name: "Enregistrer la préparation interrompue" })).toBeVisible();
  expect(calls).toBe(2);
});

test("les attentes de reprise et d’envoi sont visibles et se terminent aussi après une erreur", async ({page}) => {
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/automatic-checkpoints", async r => {
    await paused;
    await r.fulfill({ json: [{job_id:"last", completed:5, total:10, saved_at:10}] });
  });
  await page.goto("/");
  await expect(page.getByText("Recherche du dernier deck…")).toBeVisible();
  release();
  for (const [url, button, status] of [
    ["automatic-checkpoints/last/resume", "Reprendre", "Reprise du dernier deck…"],
    ["preparations", "Préparer les visuels", "Envoi du deck…"],
  ]) {
    const hold = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/" + url, async r => {
      await hold;
      await r.fulfill({ status: 422, json: {detail: "Échec de " + button} });
    });
    await page.getByLabel("Decklist", {exact:true}).fill("Island");
    const trigger = page.getByRole("button", {name:button, exact:true});
    await trigger.click();
    await expect(trigger).toBeDisabled();
    await expect(page.getByText(status)).toBeVisible();
    release();
    await expect(page.getByText("Échec de " + button)).toBeVisible();
    await expect(page.getByText(status)).toHaveCount(0);
    await expect(trigger).toBeEnabled();
  }
});
