import { test, expect } from "./fixtures";

for (const observe of [true, false]) test(`galerie de 2 100 éditions : pagination bornée, miniatures et aperçu au clavier (observation ${observe})`, async ({ page }) => {
  if (!observe) await page.addInitScript(() => {
    Object.defineProperty(window, "IntersectionObserver", { value: undefined });
  });
  const candidates = Array.from({length: 2100}, (_, i) => ({id:`id-${i}`, name:"Island", lang:"en", set_name:i === 2099 ? "Édition spéciale" : "Édition commune", collector_number:String(i)}));
  const choice = {printing_id:"id-0",face_mode:"both"};
  const entry = { index:0, name:"Island", board:"mainboard", quantity:1, candidates, selected:candidates[0], selected_images:[], copy_selections:[choice], images_by_printing:{} };
  const snapshot = {job_id:"job",status:"complete",stage:"Terminé",completed:1,total:1,entries:[entry],problems:[],cancellation_requested:false};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"job"}}));
  await page.route("**/api/preparations/job", r => r.fulfill({json:snapshot}));
  let requests = 0;
  await page.route("**/printings/*/images", r => { requests++; return r.fulfill({json:{images:[{asset_id:"asset", dpi:300,width_px:750,height_px:1050}]}}); });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aagAAAAASUVORK5CYII=", "base64");
  await page.route("**/images/asset/thumbnail", r => r.fulfill({status:200,contentType:"image/png",body:png}));
  await page.goto("/"); await page.getByLabel("Decklist", {exact:true}).fill("1 Island");
  await page.getByRole("button", {name:/Préparer les visuels/}).click();
  await expect(page.getByText("Préparation terminée.")).toBeVisible();
  const start = Date.now();
  await page.getByRole("button", {name:"Choisir l’édition",exact:true}).click();
  const dialog = page.getByRole("dialog");
  const group = dialog.getByRole("group", {name:"Choisir une édition"});
  await expect(group.locator("button")).toHaveCount(30);
  await expect(group.locator("img").first()).toBeVisible();
  console.log(`2 100 éditions, première vignette (observation ${observe}) : ${Date.now()-start} ms`);
  expect(requests).toBeLessThan(80);
  if (!observe) {
    await expect(group.locator("img")).toHaveCount(30);
    expect(requests).toBe(30);
  }
  const first = group.locator("button").first(); await first.focus();
  await expect(dialog.locator(".edition-preview img").first()).toBeVisible();
  await dialog.getByLabel("Extension").selectOption({label:"Édition spéciale · EN"});
  await expect(group.locator("button")).toHaveCount(1);
  await expect(group).toContainText("Édition spéciale");
  await page.keyboard.press("Escape"); await expect(dialog).not.toBeVisible();
});

test("la galerie reste utilisable au format mobile", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const p={id:"one",name:"Island",lang:"en",set_name:"Test"};
  const snapshot={job_id:"mobile",status:"complete",stage:"Terminé",completed:1,total:1,problems:[],entries:[{index:0,name:"Island",quantity:1,board:"mainboard",candidates:[p],selected:p,selected_images:[],copy_selections:[{printing_id:"one",face_mode:"both"}]}]};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"mobile"}}));
  await page.route("**/api/preparations/mobile", r => r.fulfill({json:snapshot}));
  await page.route("**/printings/*/images", r => r.fulfill({json:{images:[]}}));
  await page.goto("/"); await page.getByLabel("Decklist",{exact:true}).fill("Island"); await page.getByRole("button",{name:/Préparer les visuels/}).click();
  await page.getByRole("button",{name:"Choisir l’édition",exact:true}).click();
  await expect(page.getByRole("dialog").getByRole("button", {name:"Appliquer les choix"})).toBeVisible();
});

test("deux panneaux sur un recto ne proposent pas de verso", async ({page}) => {
  const p={id:"one",name:"Left // Right",card_faces:[{name:"Left",image_uris:false},{name:"Right",image_uris:false}],lang:"en",set_name:"Test"};
  const snapshot={job_id:"faces",status:"complete",stage:"Terminé",completed:1,total:1,problems:[],entries:[{index:0,name:"Card",quantity:1,board:"mainboard",candidates:[p],selected:p,selected_images:[],copy_selections:[{printing_id:"one",face_mode:"both"}]}]};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"faces"}}));
  await page.route("**/api/preparations/faces", r => r.fulfill({json:snapshot}));
  await page.route("**/printings/*/images", r => r.fulfill({json:{images:[{asset_id:"a",dpi:300,width_px:750,height_px:1050}]}}));
  await page.route("**/images/*/thumbnail",r => r.fulfill({status:204}));
  await page.goto("/"); await page.getByLabel("Decklist",{exact:true}).fill("Card"); await page.getByRole("button",{name:/Préparer les visuels/}).click();
  await page.getByRole("button",{name:"Choisir l’édition",exact:true}).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".edition-preview img")).toHaveCount(1);
  await expect(dialog.getByLabel("Faces à imprimer")).toHaveCount(0);
});

test("la sélection de face est transmise à l’application", async ({page}) => {
  const p={id:"one",name:"Card",lang:"en",set_name:"Test"};
  const snapshot={job_id:"faces",status:"complete",stage:"Terminé",completed:1,total:1,problems:[],entries:[{index:0,name:"Card",quantity:1,board:"mainboard",candidates:[p],selected:p,selected_images:[],copy_selections:[{printing_id:"one",face_mode:"both"}]}]};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"faces"}}));
  await page.route("**/api/preparations/faces", r => r.fulfill({json:snapshot}));
  await page.route("**/printings/*/images", r => r.fulfill({json:{images:[{asset_id:"a",dpi:300,width_px:750,height_px:1050},{asset_id:"b",dpi:300,width_px:750,height_px:1050}]}}));
  await page.route("**/images/*/thumbnail",r => r.fulfill({status:204}));
  let saved: unknown; await page.route("**/selections", async r => {saved=r.request().postDataJSON();await r.fulfill({json:snapshot});});
  await page.goto("/"); await page.getByLabel("Decklist",{exact:true}).fill("Card"); await page.getByRole("button",{name:/Préparer les visuels/}).click();
  await page.getByRole("button",{name:"Choisir l’édition",exact:true}).click();
  const dialog=page.getByRole("dialog"); await dialog.getByLabel("Faces à imprimer").selectOption("face2");
  await dialog.getByRole("button",{name:"Appliquer les choix"}).click();
  expect(saved).toEqual([{printing_id:"one",face_mode:"face2"}]);
});

for (const mobile of [false, true]) test(`défilement isolé (${mobile ? "mobile" : "bureau"})`, async ({ page }) => {
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1200, height: 800 });
  const candidates = Array.from({ length: 30 }, (_, i) => ({ id: `scroll-${i}`, name: "Island", lang: "en", set_name: `Set ${i}` }));
  const snapshot = { job_id: "scroll", status: "complete", stage: "Terminé", completed: 1, total: 1, problems: [], entries: [{ index: 0, name: "Island", quantity: 1, board: "mainboard", candidates, selected: candidates[0], selected_images: [], copy_selections: [{ printing_id: candidates[0].id, face_mode: "both" }] }] };
  await page.route("**/api/preparations", r => r.fulfill({ status: 202, json: { job_id: "scroll" } }));
  await page.route("**/api/preparations/scroll", r => r.fulfill({ json: snapshot }));
  await page.route("**/printings/*/images", r => r.fulfill({ json: { images: [] } }));
  await page.goto("/");
  await page.getByLabel("Decklist", { exact: true }).fill("Island");
  await page.getByRole("button", { name: /Préparer les visuels/ }).click();
  await page.getByRole("button", { name: "Choisir l’édition", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const scroller = dialog.locator(mobile ? ".edition-body" : ".edition-options");
  const before = await page.evaluate(() => window.scrollY);
  await scroller.hover();
  await page.mouse.wheel(0, 550);
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await scroller.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.mouse.wheel(0, 1000);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");
});
