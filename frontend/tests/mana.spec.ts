import { expect, test } from "./fixtures";

test("coût de mana local : symboles, hybride et repli pour une notation inconnue", async ({ page }) => {
  const printing = {id:"mana",name:"Mana Test",lang:"en",set_name:"Test",type_line:"Creature",mana_cost:"{2}{W}{U/P}{UNKNOWN}"};
  const job = {job_id:"mana",status:"complete",stage:"Terminé",completed:1,total:1,problems:[],cancellation_requested:false,entries:[{index:0,name:"Mana Test",board:"mainboard",quantity:1,candidates:[printing],selected:printing,selected_images:[]}]};
  await page.route("**/api/preparations", r => r.fulfill({status:202,json:{job_id:"mana"}}));
  await page.route("**/api/preparations/mana", r => r.fulfill({json:job}));
  await page.goto("/"); await page.getByLabel("Decklist", {exact:true}).fill("Mana Test");
  await page.getByRole("button", {name:/Préparer les visuels/}).click();
  const mana = page.getByLabel("Coût en mana : 2 mana générique, blanc, bleu ou phyrexian, {UNKNOWN}");
  await expect(mana).toBeVisible();
  await expect(mana.locator("img")).toHaveCount(3);
  await expect(mana.getByText("{UNKNOWN}")).toBeVisible();
  for (const img of await mana.locator("img").all()) {
    await expect.poll(() => img.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(await img.getAttribute("src")).toMatch(/^\/mana-scryfall\/[A-Za-z0-9_-]+\.svg$/);
  }
  await page.getByRole("button", {name:"Liste",exact:true}).click();
  await expect(page.getByLabel("Coût en mana : 2 mana générique, blanc, bleu ou phyrexian, {UNKNOWN}")).toBeVisible();
});
