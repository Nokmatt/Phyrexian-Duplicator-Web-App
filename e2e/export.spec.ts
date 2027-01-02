import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { PDFDocument } from "@cantoo/pdf-lib";
import { type Download, expect, type Page, test } from "@playwright/test";

/** Simule Scryfall. Les réglages rendus peuvent changer pendant le test. */
async function mockScryfall(page: Page, { imageStatus = 200, imageDelay = 0 } = {}) {
  const network = { imageStatus, imageDelay, originals: 0 };
  await page.route("https://api.scryfall.com/**", (route) => {
    if (route.request().url().includes("/search")) return route.fulfill({ status: 404, json: {} });
    const { identifiers } = route.request().postDataJSON() as { identifiers: { name: string }[] };
    const data = identifiers
      .filter(({ name }) => !/Absente|Opt 2|https/.test(name ?? ""))
      .map(({ name }) => ({
        id: name,
        name,
        set: "cmm",
        collector_number: "1",
        lang: "en",
        image_uris: {
          normal: `https://cards.scryfall.io/normal/${encodeURIComponent(name)}.jpg`,
          png: `https://cards.scryfall.io/png/${encodeURIComponent(name)}.png`,
        },
      }));
    return route.fulfill({ json: { data, not_found: [] } });
  });
  await page.route("https://cards.scryfall.io/**", async (route) => {
    if (!route.request().url().includes("/png/"))
      return route.fulfill({ path: "tests/fixtures/card.jpg" });
    // La mesure de la taille ne lit que le début du fichier : ce n'est pas un téléchargement.
    if (route.request().headers().range)
      return route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        path: "tests/fixtures/card.png",
      });
    network.originals += 1;
    await new Promise((resolve) => setTimeout(resolve, network.imageDelay));
    // L'arrêt de l'export coupe la requête : la réponse n'a alors plus de destinataire.
    return route
      .fulfill({
        status: network.imageStatus,
        headers: { "access-control-allow-origin": "*" },
        path: "tests/fixtures/card.png",
      })
      .catch(() => {});
  });
  return network;
}

const create = (page: Page) => page.getByRole("button", { name: "Créer le PDF" });
const stop = (page: Page) => page.getByRole("button", { name: "Arrêter" });
const READY = "PDF prêt. Imprime-le à 100 %, sans ajustement.";

async function prepare(page: Page, text: string) {
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(text);
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(create(page)).toBeVisible();
}

function recordDownloads(page: Page) {
  const downloads: Download[] = [];
  // Sans lecteur de PDF, l'onglet ouvert par Safari télécharge aussi le fichier, sous un autre nom.
  page.on("download", (download) => {
    if (download.suggestedFilename().startsWith("phyrexian-foundry")) downloads.push(download);
  });
  return downloads;
}

test("84 E1 : le PDF porte le nom du deck gardé dans Vault", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  await page.getByRole("link", { name: "Vault" }).click();
  await page.getByRole("button", { name: "Enregistrer le deck" }).click();
  await page.getByLabel("Nom du deck").fill("Artefacts : essai 2");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Artefacts : essai 2" })).toBeVisible();
  await page.getByRole("link", { name: "Duplicator", exact: true }).click();
  const waiting = page.waitForEvent("download");
  await create(page).click();
  expect((await waiting).suggestedFilename().replaceAll("_", " ")).toBe("Artefacts essai 2.pdf");
});

test("plan 1, parcours complet : 10 Sol Ring donnent un PDF de 2 pages", async ({ page }) => {
  const network = await mockScryfall(page);
  await prepare(page, "10 Sol Ring");
  await expect(page.getByText("10 cartes prêtes · 10 faces · 2 feuilles A4")).toBeVisible();
  await expect(page.getByLabel("Par défaut (cartes collées)")).toBeChecked();

  const waiting = page.waitForEvent("download");
  await create(page).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toBe("phyrexian-foundry.pdf");
  const bytes = await readFile(await file.path());
  expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  await expect(page.getByText(READY)).toBeVisible();
  expect(network.originals).toBe(1);
});

test("une image WebP s'imprime aussi, au pixel près", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const webp = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(74, 104);
    canvas.getContext("2d")?.fillRect(0, 0, 74, 104);
    const blob = await canvas.convertToBlob({ type: "image/webp", quality: 1 });
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  await page.route("https://cards.scryfall.io/png/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "image/webp",
      body: Buffer.from(webp),
    }),
  );
  const waiting = page.waitForEvent("download");
  await create(page).click();
  const bytes = await readFile(await (await waiting).path());
  expect(bytes.toString("latin1")).toMatch(/\/Width 74\b/);
});

test("un visuel français trouvé pendant la création relance le PDF tout seul", async ({ page }) => {
  const network = await mockScryfall(page);
  network.imageDelay = 1500;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("https://api.scryfall.com/cards/search**", async (route) => {
    if (!decodeURIComponent(route.request().url()).includes("digital"))
      return route.fulfill({ status: 404, json: {} });
    await held;
    return route.fulfill({
      json: {
        data: [
          {
            id: "Sol Ring fr",
            name: "Sol Ring",
            set: "cmm",
            collector_number: "1",
            lang: "fr",
            image_uris: {
              normal: "https://cards.scryfall.io/normal/fr.jpg",
              png: "https://cards.scryfall.io/png/fr.png",
            },
          },
        ],
      },
    });
  });
  const originals: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/png/") && !request.headers().range) originals.push(request.url());
  });
  const downloads = recordDownloads(page);
  await prepare(page, "4 Sol Ring");
  await create(page).click();
  await expect.poll(() => originals.length).toBe(1);
  release();
  await expect(page.getByText(READY)).toBeVisible();
  // Le navigateur annonce parfois le fichier juste après le message.
  await expect.poll(() => downloads.length).toBe(1);
  expect(originals).toEqual([
    "https://cards.scryfall.io/png/Sol%20Ring.png",
    "https://cards.scryfall.io/png/fr.png",
  ]);
  // Le PDF en cours reste celui de la personne : elle peut encore l'arrêter.
  await create(page).click();
  await stop(page).click();
  await expect(page.getByText("Création arrêtée.")).toBeVisible();
});

test("une quantité changée pendant la création arrête l'ancien PDF", async ({ page }) => {
  const network = await mockScryfall(page);
  network.imageDelay = 1500;
  const downloads = recordDownloads(page);
  await prepare(page, "4 Sol Ring");
  await create(page).click();
  await expect(stop(page)).toBeVisible();
  await page
    .getByRole("spinbutton")
    .or(page.locator('input[inputmode="numeric"]'))
    .first()
    .fill("7");
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("La liste a changé pendant la création : relance le PDF."),
  ).toBeVisible();
  await page.waitForTimeout(2000);
  expect(downloads).toHaveLength(0);

  network.imageDelay = 0;
  await create(page).click();
  await expect(page.getByText(READY)).toBeVisible();
  // Le navigateur annonce parfois le fichier juste après le message.
  await expect.poll(() => downloads.length).toBe(1);
});

test("A2: « PDF prêt » disparaît dès qu'une quantité change", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const waiting = page.waitForEvent("download");
  await create(page).click();
  await waiting;
  await expect(page.getByText(READY)).toBeVisible();
  await page.getByRole("button", { name: "Augmenter la quantité de Sol Ring" }).click();
  await expect(page.getByText(READY)).toHaveCount(0);
  await expect(create(page)).toBeVisible();
});

test("le réglage massicot change le PDF", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "9 Sol Ring");
  const sizes: number[] = [];
  for (const profile of ["Personnalisé", "Par défaut (cartes collées)"]) {
    await page.getByLabel(profile).check();
    if (profile === "Personnalisé") await page.getByLabel("Espace", { exact: true }).fill("0,508");
    const waiting = page.waitForEvent("download");
    await create(page).click();
    sizes.push((await readFile(await (await waiting).path())).length);
    await expect(page.getByText(READY)).toBeVisible();
  }
  expect(sizes[0]).not.toBe(sizes[1]);
});

test("Aperçu E1 à E3 : la feuille s'agrandit, change de page et rend le focus", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "10 Sol Ring");
  await page.getByLabel("Personnalisé").check();
  const enlarge = page.getByRole("button", { name: "Agrandir l'aperçu" });
  await enlarge.click();
  const large = page.getByRole("dialog", { name: "Aperçu de la feuille" });
  const box = await large.boundingBox();
  const screen = page.viewportSize();
  if (!box || !screen) throw new Error("aperçu absent");
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
  expect((await large.getByRole("img").boundingBox())?.height).toBeGreaterThan(screen.height * 0.7);
  await expect(large.getByText("Page 1 sur 2")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(large.getByText("Page 2 sur 2")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(large).toBeHidden();
  await expect(enlarge).toBeFocused();
  // La grande vue se vide juste après sa fermeture : il ne reste alors que l'aperçu.
  await expect(page.getByText("Page 2 sur 2")).toHaveCount(1);
  await expect(page.getByText("Page 2 sur 2")).toBeVisible();

  await enlarge.press("Enter");
  await large.getByRole("button", { name: "Page précédente" }).click();
  await expect(large.getByText("Page 1 sur 2")).toBeVisible();
  await large.getByRole("button", { name: "Fermer" }).click();
  await expect(large).toBeHidden();
  await enlarge.click();
  await page.mouse.click(5, 5);
  await expect(large).toBeHidden();
});

test("Personnalisé : caché par défaut, bloque un réglage impossible, garde ses valeurs", async ({
  page,
}) => {
  await mockScryfall(page);
  const downloads = recordDownloads(page);
  await prepare(page, "10 Sol Ring");
  const gap = page.getByLabel("Espace", { exact: true });
  await expect(gap).toHaveCount(0);
  await page.getByLabel("Personnalisé").check();
  await expect(page.getByRole("img", { name: "Aperçu de la feuille" })).toBeVisible();

  await gap.fill("9");
  await expect(page.getByText("Espace : écris une valeur entre 0 et 5 mm.")).toBeVisible();
  await create(page).click({ force: true });
  await expect(page.getByText("Création du PDF…")).toHaveCount(0);
  expect(downloads).toHaveLength(0);
  await gap.fill("2");

  await page.getByLabel("Recto verso").check();
  await expect(page.getByText("Page 1 sur 4")).toBeVisible();
  await expect(page.getByText("10 cartes prêtes · 10 faces · 2 feuilles A4")).toBeVisible();
  await page.route("https://backs.scryfall.io/**", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      path: "tests/fixtures/card.png",
    }),
  );
  const waiting = page.waitForEvent("download");
  await create(page).click();
  const bytes = await readFile(await (await waiting).path());
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(4);

  await page.reload();
  await expect(page.getByLabel("Par défaut (cartes collées)")).toBeChecked();
  await page.getByLabel("Personnalisé").check();
  await expect(gap).toHaveValue("2");
  await expect(page.getByLabel("Recto verso")).toBeChecked();
  await page.getByRole("button", { name: "Reprendre les valeurs par défaut" }).click();
  await expect(gap).toHaveValue("0");
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.screenshot({ path: "test-results/personnalise-320.png", fullPage: true });
});

test("Dos E1 à E4 : une image de l'appareil devient le dos, reste, puis se retire", async ({
  page,
}) => {
  await mockScryfall(page);
  const classic: string[] = [];
  await page.route("https://backs.scryfall.io/**", (route) => {
    classic.push(route.request().url());
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      path: "tests/fixtures/card.png",
    });
  });
  await prepare(page, "1 Sol Ring");
  await page.getByLabel("Personnalisé").check();
  await page.getByLabel("Recto verso").check();
  const chosen = page.getByRole("img", { name: "Dos choisi" });
  await expect(page.getByRole("button", { name: "Choisir un autre dos" })).toBeVisible();
  const input = page.getByLabel("Choisir un autre dos").and(page.locator("input"));
  await input.setInputFiles("tests/fixtures/card.jpg");
  await expect(chosen).toBeVisible();
  // Un mauvais fichier ne remplace pas le dos.
  await input.setInputFiles({
    name: "faux.png",
    mimeType: "image/png",
    buffer: Buffer.from("ceci n'est pas une image"),
  });
  await expect(page.getByText("Cette image ne s'ouvre pas")).toBeVisible();
  await expect(chosen).toBeVisible();

  await page.reload();
  await page.getByLabel("Personnalisé").check();
  await expect(chosen).toBeVisible();
  await page.getByRole("button", { name: "Page suivante" }).click();
  await expect(
    page.getByRole("img", { name: "Aperçu de la feuille" }).locator("image"),
  ).toHaveAttribute("href", /^blob:/);
  classic.length = 0;
  const waiting = page.waitForEvent("download");
  await create(page).click();
  const bytes = await readFile(await (await waiting).path());
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  expect(classic).toEqual([]);

  await page.getByRole("button", { name: "Reprendre le dos classique" }).click();
  await expect(chosen).toHaveCount(0);
  await page.reload();
  await page.getByLabel("Personnalisé").check();
  await expect(page.getByRole("button", { name: "Choisir un autre dos" })).toBeVisible();
  await expect(chosen).toHaveCount(0);

  await input.setInputFiles("tests/fixtures/card.jpg");
  await expect(chosen).toBeVisible();
  await page.getByRole("button", { name: "Reset" }).click();
  await page.getByRole("button", { name: "Confirmer" }).click();
  // Dans la même page, puis dans une page neuve : retiré de l'écran et de la mémoire.
  await page.getByLabel("Liste de cartes").fill("1 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await page.getByLabel("Personnalisé").check();
  await page.getByLabel("Recto verso").check();
  await expect(page.getByRole("button", { name: "Choisir un autre dos" })).toBeVisible();
  await expect(chosen).toHaveCount(0);
  await prepare(page, "1 Sol Ring");
  await page.getByLabel("Personnalisé").check();
  await page.getByLabel("Recto verso").check();
  await expect(page.getByRole("button", { name: "Choisir un autre dos" })).toBeVisible();
  await expect(chosen).toHaveCount(0);
});

test("Léger E1 à E4 : les PNG passent en JPEG seulement si la pastille est active", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const jpegs = async () => {
    const waiting = page.waitForEvent("download");
    await create(page).click();
    const bytes = await readFile(await (await waiting).path());
    return bytes.toString("latin1").split("/DCTDecode").length - 1;
  };
  await page.getByLabel("Personnalisé").check();
  expect(await jpegs()).toBe(0);
  await page.getByLabel("Fichier léger").check();
  await expect(page.getByText(READY)).toHaveCount(0);
  expect(await jpegs()).toBe(1);

  await page.reload();
  // Massicot garde toujours les images d'origine.
  await expect(page.getByLabel("Par défaut (cartes collées)")).toBeChecked();
  expect(await jpegs()).toBe(0);
  await page.getByLabel("Personnalisé").check();
  await expect(page.getByLabel("Fichier léger")).toBeChecked();
});

test("un double clic ne lance qu'un seul export", async ({ page }) => {
  const network = await mockScryfall(page, { imageDelay: 300 });
  const downloads = recordDownloads(page);
  await prepare(page, "1 Sol Ring");
  await create(page).dblclick();
  await expect(page.getByText(READY)).toBeVisible();
  // Le navigateur annonce parfois le fichier juste après le message.
  await expect.poll(() => downloads.length).toBe(1);
  expect(network.originals).toBe(1);
});

test("plan 2, arrêt : aucun fichier, puis un nouvel export réussit", async ({ page }) => {
  const network = await mockScryfall(page, { imageDelay: 1500 });
  const downloads = recordDownloads(page);
  await prepare(page, "1 Sol Ring\n1 Island");
  await create(page).click();
  await expect(page.getByRole("progressbar", { name: "Création du PDF…" })).toBeVisible();
  await expect(page.getByText("0 image sur 2")).toBeVisible();
  await stop(page).click();
  await expect(page.getByText("Création arrêtée.")).toBeVisible();
  await expect(stop(page)).toHaveCount(0);
  expect(downloads).toHaveLength(0);

  network.imageDelay = 0;
  await create(page).click();
  await expect(page.getByText(READY)).toBeVisible();
  // Le navigateur annonce le téléchargement un instant après le message.
  await expect.poll(() => downloads.length).toBe(1);
});

test("plan 3, erreur : image en 404, liste conservée, nouvel export possible", async ({ page }) => {
  const network = await mockScryfall(page, { imageStatus: 404 });
  const downloads = recordDownloads(page);
  await prepare(page, "1 Sol Ring");
  await create(page).click();
  await expect(page.getByRole("alert")).toContainText("Le PDF n'a pas pu être créé");
  await expect(page.getByRole("alert")).toContainText("l'image de « Sol Ring » manque");
  await expect(page.getByLabel("Liste de cartes")).toHaveValue("1 Sol Ring");
  expect(downloads).toHaveLength(0);

  network.imageStatus = 200;
  await create(page).click();
  await expect(page.getByText(READY)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("plan 4, clavier : parcours complet sans souris", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await expect(page.getByLabel("Liste de cartes")).toBeVisible();
  // Le premier arrêt est le lien « Aller au contenu », qui passe l'en-tête.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Replier la liste" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Lien d'un deck")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Liste de cartes")).toBeFocused();
  await expect(page.getByLabel("Liste de cartes")).toBeEditable();
  await page.keyboard.type("1 Sol Ring");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(create(page)).toBeVisible();
  // La barre est au-dessus de la liste : on y remonte.
  const massicot = page.getByLabel("Par défaut (cartes collées)");
  const gap = page.getByLabel("Espace", { exact: true });
  const keep = page.getByRole("button", { name: "Enregistrer le deck" });
  await expect(keep).toBeVisible();
  for (let back = 0; back < 4; back += 1) await page.keyboard.press("Shift+Tab");
  await expect(keep).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(create(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(massicot).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByLabel("Personnalisé")).toBeChecked();
  await expect(gap).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Replier les réglages" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(create(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(gap).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(gap).toHaveValue("0,25");
  for (let back = 0; back < 4; back += 1) await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("ArrowUp");
  await expect(massicot).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(create(page)).toBeFocused();
  const waiting = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  await waiting;
  await expect(create(page)).toBeFocused();
});

test("une nouvelle liste arrête l'export en cours", async ({ page }) => {
  await mockScryfall(page, { imageDelay: 800 });
  const downloads = recordDownloads(page);
  await prepare(page, "1 Sol Ring");
  await create(page).click();
  await page.getByLabel("Liste de cartes").fill("1 Island");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("img", { name: "Island" })).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(
    page.getByText("La liste a changé pendant la création : relance le PDF."),
  ).toHaveCount(0);
  expect(downloads).toHaveLength(0);
});

test("cartes absentes annoncées, sans défaut d'accessibilité ni débordement à 320 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring\n2 Carte Absente\n1 Opt 2 Island\nhttps://archidekt.com/decks/1");
  await expect(page.getByText("4 cartes introuvables ne seront pas dans le PDF.")).toBeVisible();
  await expect(page.getByText("Opt 2 Island (écris une seule carte par ligne)")).toBeVisible();
  await expect(
    page.getByText(/decks\/1 \(colle ce lien dans le champ « Lien d'un deck »/),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

/** Le navigateur des essais n'affiche pas les PDF : celui de la personne, si. */
const showsPdf = () =>
  Object.defineProperty(Navigator.prototype, "pdfViewerEnabled", { get: () => true });

test("le PDF fini s'ouvre aussi dans un nouvel onglet", async ({ page, browserName }) => {
  await page.addInitScript(showsPdf);
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const tab = page.waitForEvent("popup");
  // Sans lecteur de PDF, l'onglet des essais télécharge aussi le fichier, sous un autre nom.
  const file = page.waitForEvent("download", (download) =>
    download.suggestedFilename().startsWith("phyrexian-foundry"),
  );
  await create(page).click();
  // Le Firefox des essais ferme lui-même l'onglet du fichier qu'il télécharge.
  const opened = await tab;
  if (browserName !== "firefox") expect(opened.isClosed()).toBe(false);
  expect((await file).suggestedFilename()).toBe("phyrexian-foundry.pdf");
  await expect(page.getByText(READY, { exact: true })).toBeVisible();
  const again = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Ouvrir le PDF" }).click();
  await again;
});

test("onglet bloqué par le navigateur : le PDF est téléchargé et un bouton l'ouvre", async ({
  page,
}) => {
  await page.addInitScript(showsPdf);
  await page.addInitScript(() => {
    const open = window.open.bind(window);
    let blocked = true;
    window.open = (...args) => {
      if (!blocked) return open(...args);
      blocked = false;
      return null;
    };
  });
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring");
  const file = page.waitForEvent("download");
  await create(page).click();
  await file;
  await expect(page.getByText("Ton navigateur a bloqué l'onglet")).toBeVisible();
  const tab = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Ouvrir le PDF" }).click();
  await tab;
});

test("Exemplaires E4+E5 : deux visuels sur une ligne donnent un PDF avec les deux images", async ({
  page,
}) => {
  const network = await mockScryfall(page);
  const card = (id: string) => {
    const url = (size: string) => `https://cards.scryfall.io/${size}/${id}.png`;
    const face = { name: "Forest", previewUrl: url("normal"), originalUrl: url("png") };
    return { id, name: "Forest", set: "abc", number: id, lang: "fr", faces: [face] };
  };
  const savedAt = "2026-12-31T12:00:00.000Z";
  const snapshot = {
    version: 1,
    savedAt,
    text: "4 Forest",
    status: "ready",
    entries: [
      {
        line: { line: 1, quantity: 4, name: "Forest", section: "main" },
        card: card("a"),
        fallback: false,
        alternates: [card("b")],
        copyChoices: [0, 1],
      },
    ],
    problems: [],
  };
  await page.goto("/library");
  await page.locator("input[type=file]").setInputFiles({
    name: "forets.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, name: "Forêts", savedAt, snapshot })),
  });
  await page.getByRole("button", { name: "Ouvrir" }).click();
  await expect(page.getByText("4 cartes prêtes · 4 faces · 1 feuille A4")).toBeVisible();
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  const waiting = page.waitForEvent("download");
  await create(page).click();
  await waiting;
  expect(network.originals).toBe(2);

  // Une seule carte restante : le second visuel n'est plus demandé.
  const quantity = page.getByRole("textbox", { name: "Quantité de Forest" });
  await quantity.fill("1");
  await quantity.press("Enter");
  await expect(page.getByText("1 carte prête · 1 face · 1 feuille A4")).toBeVisible();
  const again = page.waitForEvent("download");
  await create(page).click();
  await again;
  expect(network.originals).toBe(3);
});

const goTo = (page: Page, name: string) =>
  page.getByRole("navigation").first().getByRole("link", { name, exact: true }).click();

test("Onglets E1 : le PDF continue dans Vault, sans repartir de zéro", async ({ page }) => {
  const network = await mockScryfall(page, { imageDelay: 1500 });
  await prepare(page, "1 Sol Ring\n1 Island");
  const downloads = recordDownloads(page);
  await create(page).click();
  await expect.poll(() => network.originals).toBeGreaterThan(0);

  await goTo(page, "Vault");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vault");
  await expect(page.getByRole("progressbar", { name: "Création du PDF" })).toBeVisible();
  await expect(page.getByText(READY)).toBeVisible();
  await expect.poll(() => downloads.length).toBe(1);
  expect(network.originals).toBe(2);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);

  await goTo(page, "Duplicator");
  await expect(page.getByText(READY)).toBeVisible();
  expect(downloads).toHaveLength(1);
});

test("Onglets E2 : la préparation continue dans Vault et le temps n'y repart pas", async ({
  page,
}) => {
  await mockScryfall(page);
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("https://api.scryfall.com/cards/collection", async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill("2 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  const bar = page.getByRole("progressbar").first();
  await expect(bar).toBeVisible();
  await page.waitForTimeout(2100);

  await goTo(page, "Vault");
  await expect(bar).toBeVisible();
  await expect(page.getByRole("main").getByText(/ · [2-9] s$/)).toBeVisible();
  release();
  await expect(bar).toHaveCount(0);

  await goTo(page, "Duplicator");
  await expect(create(page)).toBeVisible();
  await expect(page.getByText("2 cartes prêtes", { exact: true })).toBeVisible();
});

test("Onglets E3 : le PDF s'arrête depuis un autre onglet", async ({ page }) => {
  await mockScryfall(page, { imageDelay: 3000 });
  await prepare(page, "1 Sol Ring");
  const downloads = recordDownloads(page);
  await create(page).click();
  await goTo(page, "Vault");
  await stop(page).click();
  await expect(page.getByRole("progressbar", { name: "Création du PDF" })).toHaveCount(0);
  await goTo(page, "Duplicator");
  await expect(create(page)).toBeVisible();
  expect(downloads).toHaveLength(0);
});
