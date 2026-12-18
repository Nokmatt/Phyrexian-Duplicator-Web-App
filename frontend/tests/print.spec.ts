import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";

test("l'impression suit l'indice de la face et permet de corriger la bonne copie", async ({page}) => {
  const front={asset_id:"front",face_index:0,width_px:750,height_px:1050,dpi:300};
  const back={asset_id:"back",face_index:1,width_px:400,height_px:560,dpi:160};
  const card={id:"two",lang:"fr",card_faces:[{image_uris:true},{image_uris:true}]};
  const entry={index:0,name:"Deux faces",board:"mainboard",quantity:2,candidates:[card],selected:card,
    copy_selections:[{printing_id:"two",face_mode:"face1"},{printing_id:"two",face_mode:"face2"}],
    selected_images:[back,front],images_by_printing:{two:[back,front]}};
  const job={job_id:"faces",status:"complete",stage:"Terminé",completed:1,total:1,entries:[entry],problems:[],cancellation_requested:false};
  await page.route("**/api/preparations",r=>r.fulfill({status:202,json:{job_id:job.job_id}}));
  await page.route("**/api/preparations/faces",r=>r.fulfill({json:job}));
  await page.route("**/images/*/thumbnail",r=>r.fulfill({status:204}));
  await page.goto("/");
  await page.getByLabel("Decklist",{exact:true}).fill("2 Deux faces");
  await page.getByRole("button",{name:/Préparer les visuels/}).click();
  await page.getByRole("button",{name:/Continuer vers l’impression/}).click();
  await page.locator(".print-warning summary").click();
  const choice=page.getByRole("button",{name:/Deux faces · exemplaire 2 · face 2 · 160 DPI/});
  await expect(choice).toBeVisible();
  await expect(page.locator(".print-warning")).not.toContainText("exemplaire 1");
  await page.getByRole("button",{name:"Générer le PDF"}).click();
  await expect(page.getByRole("button",{name:"Imprimer malgré la faible résolution"})).toBeVisible();
  await choice.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#face-mode, #edition-face-mode, select:has(option[value='face2'])").first()).toHaveValue("face2");
});


test("export recto verso et téléchargement après succès", async ({page}) => {
 const image={asset_id:"asset",dpi:300,width_px:750,height_px:1050,face_index:0};
 const entry={index:0,name:"Savra, Queen of the Golgari",board:"commander",quantity:1,candidates:[{id:"x",lang:"fr"}],selected:{id:"x",lang:"fr"},copy_selections:[{printing_id:"x",face_mode:"both"}],selected_images:[image],images_by_printing:{x:[image]}};
 const job={job_id:"job",status:"complete",stage:"Terminé",completed:1,total:1,entries:[entry],problems:[],cancellation_requested:false};
 await page.route("**/api/preparations",r=>r.fulfill({status:202,json:{job_id:"job"}}));
 await page.route("**/api/preparations/job",r=>r.fulfill({json:job}));
 await page.route("**/images/*/thumbnail",r=>r.fulfill({status:204}));
 let release!: () => void;
 const pending = new Promise<void>(resolve => { release = resolve; });
 let sent:unknown;
 await page.route("**/api/preparations/job/exports",async r=>{sent=r.request().postDataJSON();await pending;await r.fulfill({status:202,json:{job_id:"export"}});});
 await page.route("**/api/exports/export",r=>r.fulfill({json:{job_id:"export",status:"complete",stage:"Terminé",completed:1,total:1,problems:[],cancellation_requested:false}}));
 await page.goto("/"); await page.getByLabel("Decklist",{exact:true}).fill("Savra");
 await page.getByRole("button",{name:/Préparer les visuels/}).click();
 await page.getByRole("button",{name:/Continuer vers l’impression/}).click();
 await expect(page.getByLabel("Nom du fichier PDF")).toHaveValue("Deck-savraqueenofthegolgari.pdf");
 await page.getByLabel("Imprimer en recto verso").check();
 await expect(page.getByLabel("Dos Magic classique")).toBeChecked();
 await page.getByRole("button",{name:"Générer le PDF"}).click();
 await expect(page.getByText("Préparation du PDF…")).toBeVisible();
 await expect(page.getByRole("button",{name:"Générer le PDF"})).toBeDisabled();
 release();
 await expect(page.getByRole("progressbar", { name: "Progression de génération" })).toBeVisible();
 await expect(page.getByRole("link",{name:"Télécharger le PDF"})).toHaveAttribute("href","/api/exports/export/download");
 // The download is a link styled as a primary action in both palettes.
 const download = page.getByRole("link", {name:"Télécharger le PDF"});
 for (const theme of ["dark", "light"]) {
   if (theme === "light") await page.getByRole("button", {name:/Mode clair/}).click();
   await page.mouse.move(0, 0);
   const colors = (el: Element) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor];
   expect(await download.evaluate(colors)).toEqual(await page.locator(".print-panel form .primary").evaluate(colors));
   const contrast = await new AxeBuilder({page}).include(".print-download").withRules(["color-contrast"]).analyze();
   expect(contrast.violations).toEqual([]);
   expect(contrast.incomplete).toEqual([]);
 }
 expect(sent).toEqual({filename:"Deck-savraqueenofthegolgari.pdf",duplex:true,back_mode:"official"});
});

test("sérialise les réglages pour éviter l’écrasement par une requête ancienne", async ({page}) => {
 const entry={index:0,name:"Island",board:"mainboard",quantity:1,candidates:[],selected:null,selected_images:[]};
 const job={job_id:"race",status:"complete",stage:"Terminé",completed:1,total:1,entries:[entry],problems:[],cancellation_requested:false};
 await page.route("**/api/preparations",r=>r.fulfill({status:202,json:{job_id:"race"}}));
 await page.route("**/api/preparations/race",r=>r.fulfill({json:job}));
 let release:()=>void = ()=>{}; const hold=new Promise<void>(resolve=>{release=resolve;});
 const seen:unknown[]=[];
 await page.route("**/api/preparations/race/draft-settings",async route=>{seen.push(route.request().postDataJSON());if(seen.length===1)await hold;await route.fulfill({json:{ok:true}});});
 await page.goto("/"); await page.getByLabel("Decklist",{exact:true}).fill("Island"); await page.getByRole("button",{name:/Préparer les visuels/}).click();
 await expect.poll(()=>seen.length).toBe(1);
 await page.getByRole("button",{name:/Continuer vers l’impression/}).click();
 await page.getByLabel("Imprimer en recto verso").check();
 await page.waitForTimeout(600);
 expect(seen).toHaveLength(1);
 release();
 await expect.poll(()=>seen.length).toBe(2);
 expect(seen[1]).toEqual({duplex:true,back_mode:"official"});
});
