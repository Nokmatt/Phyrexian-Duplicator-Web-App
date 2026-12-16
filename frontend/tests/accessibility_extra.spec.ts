import { test, expect } from "./fixtures";
import AxeBuilder from "@axe-core/playwright";

async function openPrepared(page: import("@playwright/test").Page) {
  const card = {id:"one", name:"Island", lang:"en", set_name:"Example", type_line:"Land"};
  const job = {job_id:"a11y", status:"complete", stage:"Terminé", completed:1, total:1, problems:[], cancellation_requested:false,
    entries:[{index:0, name:"Island", board:"mainboard", quantity:1, selected:card, candidates:[card], selected_images:[], copy_selections:[{printing_id:"one", face_mode:"both"}]}]};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"a11y"}}));
  await page.route("**/api/preparations/a11y", r => r.fulfill({json:job}));
  await page.route("**/printings/*/images", r => r.fulfill({json:{images:[]}}));
  await page.goto("/"); await page.getByLabel("Decklist", {exact:true}).fill("Island");
  await page.getByRole("button", {name:/Préparer les visuels/}).click();
  await page.getByRole("button", {name:"Choisir l’édition",exact:true}).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

for (const light of [false,true]) test(`dialogue d’édition : contrôle axe et clavier (${light ? "clair" : "sombre"})`, async ({page}) => {
  await openPrepared(page);
  if (light) { await page.getByRole("dialog").getByRole("button", {name:"Fermer"}).click(); await page.getByRole("button", {name:/Mode clair/}).click(); await page.getByRole("button", {name:"Choisir l’édition",exact:true}).click(); }
  const dialog=page.getByRole("dialog");
  expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape"); await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("button", {name:"Choisir l’édition",exact:true})).toBeFocused();
});

test("dialogue utilisable avec zoom CSS 200 %", async ({page}) => {
  await page.setViewportSize({width:1280,height:800});
  await openPrepared(page);
  await page.evaluate(() => {document.body.style.zoom="2";});
  const dialog=page.getByRole("dialog");
  await expect(dialog.getByRole("button",{name:"Appliquer les choix"})).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Fermer"})).toBeVisible();
  await page.keyboard.press("Escape"); await expect(dialog).not.toBeVisible();
});

test.describe("tactile simulé", () => {
  test.use({hasTouch:true, isMobile:true, viewport:{width:390,height:844}});
  test("ouvre et ferme le dialogue", async ({page}) => {
    await openPrepared(page);
    await page.getByRole("dialog").getByRole("button",{name:"Fermer"}).tap();
    await expect(page.getByRole("dialog")).not.toBeVisible();
  });
});
