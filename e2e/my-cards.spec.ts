import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const IMAGE = "tests/fixtures/card.png";
const choose = (page: Page, name: string) =>
  page.locator(`input[type=file][aria-label="Choisir une image : ${name}"]`);

async function keep(page: Page, name: string, twoFaces = false) {
  await page.goto("/incubator");
  await page.getByText("Partir d'une image").click();
  if (twoFaces) await page.getByText("Deux faces").click();
  await choose(page, twoFaces ? "Recto" : "Image de la carte").setInputFiles(IMAGE);
  if (twoFaces) await choose(page, "Verso").setInputFiles(IMAGE);
  await page.getByLabel("Nom", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  await expect(page.getByText(`${name} est dans tes cartes.`)).toBeVisible();
}

test("57 E1 : la liste gardée garde ses boutons et sa question avant de supprimer", async ({
  page,
}) => {
  await keep(page, "Dragon à moi");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Dragon à moi" })).toBeVisible();
  await page.getByRole("button", { name: "Supprimer Dragon à moi de tes cartes" }).click();
  await expect(page.getByRole("dialog")).toContainText("n'auront plus son image");
  await page.getByRole("dialog").getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("heading", { name: "Dragon à moi" })).toBeVisible();
});

test("57 E2 : le téléchargement rend les octets de l'image gardée", async ({ page }) => {
  await keep(page, "Chirurgienne gobeline");
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger l'image de Chirurgienne gobeline" }).click();
  const download = await waiting;
  expect(download.suggestedFilename().replaceAll("_", " ")).toBe("Chirurgienne gobeline.png");
  // Ce que le navigateur garde : l'image déjà mise au format d'une carte.
  const kept = await page.evaluate(async () => {
    const opening = indexedDB.open("phyrexian-foundry-creations");
    await new Promise((resolve) => opening.addEventListener("success", resolve));
    const reading = opening.result.transaction("creations").objectStore("creations").getAll();
    await new Promise((resolve) => reading.addEventListener("success", resolve));
    // Safari en navigation privée garde les octets à la place du `Blob`.
    const [image] = (reading.result[0] as { images: (Blob | { bytes: ArrayBuffer })[] }).images;
    const body = image instanceof Blob ? image : image?.bytes;
    return Array.from(new Uint8Array(await new Response(body).arrayBuffer()));
  });
  expect(kept.length).toBeGreaterThan(100);
  expect([...(await readFile(await download.path()))]).toEqual(kept);
});

test("57 E4 : deux faces donnent deux fichiers d'un seul clic", async ({ page }) => {
  await keep(page, "Loup", true);
  const downloads: string[] = [];
  page.on("download", (download) => {
    downloads.push(download.suggestedFilename().replaceAll("_", " "));
  });
  await page.getByRole("button", { name: "Télécharger l'image de Loup" }).click();
  // Le navigateur annonce deux téléchargements presque simultanés dans un ordre ou dans l'autre.
  await expect.poll(() => downloads.toSorted()).toEqual(["Loup (verso).png", "Loup.png"]);
});

test("57 E5 : une image illisible dit ce qui se passe et ne télécharge rien", async ({ page }) => {
  await keep(page, "Cassée");
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("phyrexian-foundry-creations", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("creations", "readwrite");
    const records = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = tx.objectStore("creations").getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    for (const record of records) {
      if (record.name === "Cassée") {
        tx.objectStore("creations").put({
          ...record,
          images: [{ bytes: new ArrayBuffer(0), type: "image/png" }],
        });
      }
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  const downloads: string[] = [];
  page.on("download", (download) =>
    downloads.push(download.suggestedFilename().replaceAll("_", " ")),
  );
  await page.getByRole("button", { name: "Télécharger l'image de Cassée" }).click();
  await expect(page.getByRole("alert")).toContainText("ne se lit plus");
  await expect.poll(() => downloads).toEqual([]);
});

test("57 E6 : dès six cartes, recherche sans accents et tri", async ({ page }) => {
  for (const name of ["Alpha", "Bêta", "Gamma", "Delta", "Écureuil", "Zèbre"]) {
    await keep(page, name);
  }
  await expect(page.getByRole("heading", { name: "Zèbre" })).toBeVisible();
  const search = page.getByLabel("Chercher une carte par son nom");
  await search.fill("ECUR");
  await expect(page.getByRole("heading", { name: "Écureuil" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Alpha" })).toHaveCount(0);
  await search.fill("qqq");
  await expect(page.getByText("Aucune de tes cartes ne porte ce nom.")).toBeVisible();
  await search.fill("");
  await page.getByLabel("Trier les cartes").selectOption("name");
  const headings = page.getByRole("heading", { name: /Alpha|Bêta|Gamma|Delta|Écureuil|Zèbre/ });
  await expect(headings).toHaveText(["Alpha", "Bêta", "Delta", "Écureuil", "Gamma", "Zèbre"]);

  // Sous six cartes, le champ s'en va : sa recherche ne doit plus rien cacher.
  await search.fill("zeb");
  await page.getByRole("button", { name: "Supprimer Zèbre de tes cartes" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(search).toHaveCount(0);
  await expect(headings).toHaveCount(5);
});

test("57 E6 : sous six cartes, ni recherche ni tri", async ({ page }) => {
  await keep(page, "Seule");
  await expect(page.getByLabel("Chercher une carte par son nom")).toHaveCount(0);
  await expect(page.getByLabel("Trier les cartes")).toHaveCount(0);
});

test("57 E7 : à 320 px, pas de débordement ni de défaut axe", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await keep(page, "Étroit");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("89 : un navigateur qui refuse de ranger une image garde quand même la carte et le brouillon", async ({
  page,
}) => {
  // Safari en navigation privée : mettre un Blob dans le stockage échoue.
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    const holdsBlob = (value: unknown): boolean =>
      value instanceof Blob ||
      (typeof value === "object" && value !== null && Object.values(value).some(holdsBlob));
    IDBObjectStore.prototype.put = function (value, ...key) {
      if (holdsBlob(value)) throw new DOMException("Error preparing Blob", "UnknownError");
      return put.call(this, value, ...key);
    };
  });
  await keep(page, "Dragon à moi");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Dragon à moi" })).toBeVisible();

  await page.locator('input[type=file][aria-label="Choisir l\'illustration"]').setInputFiles(IMAGE);
  await page.getByLabel("Nom", { exact: true }).fill("En cours");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByLabel("Nom", { exact: true })).toHaveValue("En cours");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
});
