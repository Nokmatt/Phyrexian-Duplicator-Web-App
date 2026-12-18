import { test, expect } from "./fixtures";

test("enregistrer puis rouvrir un deck de la bibliothèque", async ({page}) => {
 const entry={index:0,name:"Savra",board:"commander",quantity:1,candidates:[],selected:null,selected_images:[]};
 const job={job_id:"job",status:"complete",stage:"Terminé",completed:1,total:1,entries:[entry],problems:[],cancellation_requested:false};
 await page.route("**/api/preparations",r=>r.fulfill({status:202,json:{job_id:"job"}}));
 await page.route("**/api/preparations/job",r=>r.fulfill({json:job}));
 let saved:unknown;
 await page.route("**/api/preparations/job/save",async r=>{saved=r.request().postDataJSON();await r.fulfill({status:201,json:{id:"deck1",name:"Savra"}});});
 await page.route("**/api/decks",r=>r.fulfill({json:[{id:"deck1",name:"Savra"}]}));
 await page.route("**/api/decks/deck1/open",r=>r.fulfill({status:202,json:{job_id:"job"}}));
 await page.goto("/"); await page.getByLabel("Decklist",{exact:true}).fill("Savra");
 await page.getByRole("button",{name:/Préparer les visuels/}).click();
 await page.getByRole("button",{name:"Enregistrer le deck"}).click();
 await expect(page.getByLabel("Nom du deck")).toHaveValue("Savra");
 await page.getByRole("button",{name:"Enregistrer",exact:true}).click();
 expect(saved).toEqual({name:"Savra",duplex:false,back_mode:"official"});
 await page.getByRole("tab",{name:"Gestion des decks"}).click();
 await expect(page.getByRole("heading",{name:"Savra"})).toBeVisible();
 await page.getByRole("button",{name:"Ouvrir",exact:true}).click();
 await expect(page.getByText("Préparation terminée.")).toBeVisible();
 await expect(page.getByText("Savra").first()).toBeVisible();
});

test("importe une archive desktop depuis la bibliothèque", async ({page}) => {
 await page.route("**/api/decks",r=>r.fulfill({json:[]}));
 let received=false;
 await page.route("**/api/decks/import-desktop",r=>{received=true;return r.fulfill({status:201,json:{id:"desktop",name:"Ancien deck",metadata:{}}});});
 await page.goto("/"); await page.getByRole("tab",{name:"Gestion des decks"}).click();
 const label=page.getByText("Importer un deck desktop (.zip)");
 await label.locator("input").setInputFiles({name:"deck.zip",mimeType:"application/zip",buffer:Buffer.from("test")});
 await expect(page.getByRole("heading",{name:"Ancien deck"})).toBeVisible();
 expect(received).toBe(true);
});

test("enregistre puis reprend une préparation arrêtée", async ({page}) => {
 const stopped={job_id:"stopped",status:"cancelled",stage:"Arrêté",completed:1,total:2,entries:[],problems:[],cancellation_requested:true};
 const resumed={job_id:"resumed",status:"complete",stage:"Terminé",completed:2,total:2,entries:[],problems:[],cancellation_requested:false};
 await page.route("**/api/preparations",r=>r.fulfill({status:202,json:{job_id:"stopped"}}));
 await page.route("**/api/preparations/stopped",r=>r.fulfill({json:stopped}));
 await page.route("**/api/preparations/stopped/save-checkpoint",r=>r.fulfill({status:201,json:{id:"checkpoint",name:"En cours"}}));
 await page.route("**/api/decks",r=>r.fulfill({json:[{id:"checkpoint",name:"En cours",metadata:{checkpoint:{version:1}}}]}));
 let resumedRequest=false;
 await page.route("**/api/decks/checkpoint/resume",r=>{resumedRequest=true;return r.fulfill({status:202,json:{job_id:"resumed",metadata:{}}});});
 await page.route("**/api/preparations/resumed",r=>r.fulfill({json:resumed}));
 await page.goto("/"); await page.getByLabel("Decklist",{exact:true}).fill("Island");
 await page.getByRole("button",{name:/Préparer les visuels/}).click();
 await page.getByRole("button",{name:"Enregistrer la préparation interrompue"}).click();
 await expect(page.getByText("Préparation interrompue")).toBeVisible();
 await page.getByRole("button",{name:"Reprendre",exact:true}).click();
 await expect(page.getByText("Préparation terminée.")).toBeVisible();
 expect(resumedRequest).toBe(true);
});

test("propose la reprise automatique après fermeture", async ({page}) => {
 const point={job_id:"first",completed:1,total:2};
 await page.route("**/api/automatic-checkpoints",r=>r.fulfill({json:[point]}));
 let requested=false;
 await page.route("**/api/automatic-checkpoints/first/resume",r=>{requested=true;return r.fulfill({status:202,json:{job_id:"next"}});});
 await page.route("**/api/preparations/next",r=>r.fulfill({json:{job_id:"next",status:"complete",stage:"Terminé",completed:2,total:2,entries:[],problems:[],cancellation_requested:false}}));
 await page.goto("/"); await expect(page.getByRole("heading",{name:"Travaux récupérables"})).toBeVisible();
 await expect(page.getByText("Cartes préparées : 1 / 2")).toBeVisible();
 await page.getByRole("button",{name:"Reprendre",exact:true}).click();
 await expect(page.getByText("Préparation terminée.")).toBeVisible(); expect(requested).toBe(true);
});

test("récupère un deck préparé et ses options après fermeture", async ({page}) => {
 const entry={index:0,name:"Island",board:"mainboard",quantity:1,candidates:[],selected:null,selected_images:[]};
 const metadata={duplex:true,back_mode:"custom",back:{asset_id:"saved-back"}};
 const job={job_id:"restored",status:"complete",stage:"Terminé",completed:1,total:1,entries:[entry],problems:[],cancellation_requested:false};
 await page.route("**/api/finished-drafts",r=>r.fulfill({json:[{draft_id:"draft1",name:"Deck sauvegardé",count:1,saved_at:1}]}));
 await page.route("**/api/finished-drafts/draft1/open",r=>r.fulfill({status:202,json:{job_id:"restored",metadata}}));
 await page.route("**/api/preparations/restored",r=>r.fulfill({json:job}));
 let savedSettings:unknown;
 await page.route("**/api/preparations/restored/draft-settings",async r=>{savedSettings=r.request().postDataJSON();await r.fulfill({json:{ok:true}});});
 await page.goto("/"); await page.getByRole("button",{name:"Ouvrir Deck sauvegardé"}).click();
 await expect(page.getByText("Préparation terminée.")).toBeVisible();
 await page.getByRole("button",{name:/Continuer vers l’impression/}).click();
 await expect(page.getByLabel("Imprimer en recto verso")).toBeChecked();
 await expect(page.getByLabel("Dos personnalisé",{exact:true})).toBeChecked();
 await expect.poll(()=>savedSettings).toEqual({duplex:true,back_mode:"custom",back_asset_id:"saved-back"});
});


test("la reprise ne propose que la sauvegarde automatique la plus récente", async ({page}) => {
 await page.route("**/api/automatic-checkpoints", r => r.fulfill({json:[{job_id:"old",completed:1,total:10,saved_at:10},{job_id:"new",completed:3,total:10,saved_at:30}]}));
 await page.route("**/api/finished-drafts", r => r.fulfill({json:[{draft_id:"draft",name:"Ancien deck",count:100,saved_at:20}]}));
 await page.goto("/");
 await expect(page.getByText("Cartes préparées : 3 / 10")).toBeVisible();
 await expect(page.getByText("Cartes préparées : 1 / 10")).toHaveCount(0);
 await expect(page.getByText("Ancien deck")).toHaveCount(0);
});

test("sans deck, le clavier saute l’onglet Impression indisponible", async ({page}) => {
  await page.route("**/api/decks", route => route.fulfill({ json: [] }));
  await page.goto("/");
  await expect(page.getByRole("tab", {name:"Impression"})).toBeDisabled();
  await page.getByRole("tab", {name:"Préparation"}).press("ArrowRight");
  await expect(page.getByRole("tab", {name:"Gestion des decks"})).toBeFocused();
  await expect(page.getByRole("tabpanel", {name:"Gestion des decks"})).toBeVisible();
});
