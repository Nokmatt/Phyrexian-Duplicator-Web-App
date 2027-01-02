import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const status = (page: Page) => page.getByRole("status").first();
const exportAll = (page: Page) => page.getByRole("button", { name: "Tout exporter" });
const importFile = (
  page: Page,
  file: Parameters<ReturnType<Page["locator"]>["setInputFiles"]>[0],
) => page.locator('input[type="file"]').setInputFiles(file);

async function saveDeck(page: Page, text: string, name: string) {
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(text);
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.goto("/library");
  await page.getByRole("button", { name: "Enregistrer le deck" }).click();
  await page.getByLabel("Nom du deck").fill(name);
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(status(page)).toHaveText("Deck enregistré.");
}

async function keepCard(page: Page, name: string) {
  await page.goto("/incubator");
  await page.getByText("Partir d'une image").click();
  await page
    .locator('input[type=file][aria-label="Choisir une image : Image de la carte"]')
    .setInputFiles("tests/fixtures/card.png");
  await page.getByLabel("Nom", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  await expect(page.getByText(`${name} est dans tes cartes.`)).toBeVisible();
}

/** Les cartes gardées, images comprises, octet pour octet. */
const keptCards = (page: Page) =>
  page.evaluate(async () => {
    const opening = indexedDB.open("phyrexian-foundry-creations");
    await new Promise((resolve) => opening.addEventListener("success", resolve));
    const reading = opening.result.transaction("creations").objectStore("creations").getAll();
    await new Promise((resolve) => reading.addEventListener("success", resolve));
    opening.result.close();
    return Promise.all(
      (
        reading.result as {
          id: string;
          name: string;
          // Safari en navigation privée garde les octets à la place du `Blob`.
          images: (Blob | { bytes: ArrayBuffer; type: string })[];
        }[]
      ).map(async ({ id, name, images }) => ({
        id,
        name,
        images: await Promise.all(
          images.map(async (image) => [
            image.type,
            ...new Uint8Array(
              await new Response(image instanceof Blob ? image : image.bytes).arrayBuffer(),
            ),
          ]),
        ),
      })),
    );
  });

async function download(page: Page) {
  const waiting = page.waitForEvent("download");
  await exportAll(page).click();
  return waiting;
}

test("63 E1+E3+E4 : tout Vault revient sur un autre appareil, une seule fois", async ({
  page,
  browser,
}) => {
  await saveDeck(page, "1 Sol Ring", "Premier");
  await saveDeck(page, "2 Lightning Bolt", "Second");
  await keepCard(page, "Dragon à moi");
  await keepCard(page, "Loup");
  await page.goto("/library");
  const file = await download(page);
  expect(file.suggestedFilename().replaceAll("_", " ")).toMatch(
    /^Phyrexian Foundry \d{4}-\d{2}-\d{2}\.json$/,
  );
  await expect(status(page)).toHaveText("Sauvegarde créée : 2 decks et 2 cartes.");

  const other = await browser.newContext({ locale: "fr-FR" });
  const there = await other.newPage();
  await there.goto("/library");
  await expect(there.getByText("Aucun deck enregistré")).toBeVisible();
  await expect(exportAll(there)).toHaveCount(0);
  await importFile(there, await file.path());
  await expect(status(there)).toHaveText(
    "Ajouté : 2 decks et 2 cartes. Déjà là : 0 deck et 0 carte.",
  );
  await expect(there.getByRole("heading", { name: "Premier" })).toBeVisible();
  await expect(there.getByRole("heading", { name: "Second" })).toBeVisible();
  const before = await keptCards(page);
  expect(before).toHaveLength(2);
  expect(await keptCards(there)).toEqual(before);

  await importFile(there, await file.path());
  await expect(status(there)).toHaveText(
    "Ajouté : 0 deck et 0 carte. Déjà là : 2 decks et 2 cartes.",
  );
  await there.goto("/incubator");
  await expect(there.getByRole("heading", { name: "Dragon à moi" })).toBeVisible();
  await other.close();
});

test("63 E1+E2 : sans deck, les cartes se sauvegardent, et une carte seule s'importe", async ({
  page,
}) => {
  await keepCard(page, "Seule");
  await page.goto("/library");
  const text = await readFile(await (await download(page)).path(), "utf8");
  await expect(status(page)).toHaveText("Sauvegarde créée : 0 deck et 1 carte.");
  const line = text.split("\n")[1]?.replace(/"id":"[^"]+"/, '"id":"0123456789abcdef"') ?? "";
  await importFile(page, {
    name: "Seule.json",
    mimeType: "application/json",
    buffer: Buffer.from(line),
  });
  await expect(status(page)).toHaveText("Ajouté : 0 deck et 1 carte. Déjà là : 0 deck et 0 carte.");
  expect(await keptCards(page)).toHaveLength(2);
});

test("63 E5 : un fichier incomplet ou abîmé ne change rien", async ({ page }) => {
  await saveDeck(page, "1 Sol Ring", "Premier");
  const text = await readFile(await (await download(page)).path(), "utf8");
  const send = (content: string) =>
    importFile(page, {
      name: "abîmé.json",
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
  await send(text.replace('"decks":1', '"decks":2').replace("Premier", "Autre"));
  await expect(status(page)).toHaveText(
    "Fichier incomplet : il manque des decks ou des cartes. Rien n'a été importé.",
  );
  await send(text.replace("Premier", "Autre").slice(0, -30));
  await expect(status(page)).toHaveText(
    "Sauvegarde refusée : le fichier est abîmé. Rien n'a été importé.",
  );
  await expect(page.getByRole("heading", { name: "Autre" })).toHaveCount(0);
  await expect(exportAll(page)).toBeEnabled();
});

test("63 : le deck en cours, pas encore dans Vault, est signalé", async ({ page }) => {
  await saveDeck(page, "1 Sol Ring", "Premier");
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill("3 Opt");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.goto("/library");
  await download(page);
  await expect(status(page)).toHaveText(
    "Sauvegarde créée : 1 deck et 0 carte. Le deck en cours n'y est pas : enregistre-le d'abord dans Vault.",
  );
});

test("63 E7 : en anglais à 320 px, ni débordement ni défaut axe", async ({ browser }) => {
  const context = await browser.newContext({
    locale: "fr-FR",
    viewport: { width: 320, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await saveDeck(page, "1 Sol Ring", "Premier");
  expect((await exportAll(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.getByRole("button", { name: "Langue" }).click();
  await page.getByRole("button", { name: "English" }).click();
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export all" }).click();
  await waiting;
  await expect(status(page)).toHaveText("Backup created: 1 deck and 0 cards.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await context.close();
});
