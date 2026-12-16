// End-to-end local parity check. No browser routes or API responses are mocked.
const { chromium, expect } = require("@playwright/test");
const path = require("node:path");

async function run(base, root, source, phase) {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    page.on("pageerror", e => errors.push(e.message));
    page.on("dialog", dialog => dialog.accept());
    await page.goto(base);
    const button = name => page.getByRole("button", { name });
    if (phase === "desktop" || phase === "portable") {
      await button("Gestion des decks").click();
      const desktop = phase === "desktop";
      await page.getByLabel(desktop ? /Importer un deck desktop/ : /Importer une sauvegarde/).setInputFiles(source);
      await expect(page.locator(".library-card")).toHaveCount(1);
      await button("Gérer le cache des images").click();
      await button("Vider le cache des images").click();
      await expect(page.getByText(/fichier.*supprimé/)).toBeVisible();
      await button(/^Ouvrir$/).click();
      await expect(button(/Continuer vers l’impression/)).toBeEnabled();
      if (desktop) {
        await button("Enregistrer le deck").click();
        await expect(page.getByLabel("Nom du deck")).toHaveValue("Leader");
        await page.getByLabel("Nom du deck").fill("Transfert");
        const saved = page.waitForResponse(r => r.url().endsWith("/save") && r.ok());
        await button(/^Enregistrer$/).click();
        await saved;
        await button("Gestion des decks").click();
        const card = page.locator(".library-card").filter({hasText: "Transfert"});
        const download = page.waitForEvent("download");
        await card.getByRole("link", {name: "Télécharger"}).click();
        await (await download).saveAs(path.join(root, "handoff.zip"));
        await card.getByRole("button", {name: "Ouvrir"}).click();
      }
      await printDeck(page, root, {});
      expect(errors).toEqual([]);
      return;
    }
    await page.getByLabel("Lien public").check();
    await page.locator("#source").fill(source);
    const created = page.waitForResponse(r => r.url().endsWith("/api/preparations") && r.status() === 202);
    const t0 = Date.now();
    await button(/Préparer les visuels/).click();
    const id = (await (await created).json()).job_id;
    const painted = page.waitForFunction(() => Array.from(document.querySelectorAll('img[src*="/images/"]'))
      .some(img => img.naturalWidth > 0 && img.getBoundingClientRect().bottom > 0 &&
        img.getBoundingClientRect().top < innerHeight), undefined, {timeout: 180000})
      .then(() => Date.now() - t0, () => null);
    await expect(button(/Continuer vers l’impression/)).toBeEnabled({timeout: 300000});
    const result = { id, readyMs: Date.now() - t0, firstImageMs: await painted };
    if (phase === "cold") await printDeck(page, root, result);
    expect(errors).toEqual([]);
    process.stdout.write(JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

run(...process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 1; });

async function printDeck(page, root, result) {
  const button = name => page.getByRole("button", { name });
  await button(/Continuer vers l’impression/).click();
  const start = Date.now();
  await button("Générer le PDF").click();
  if (await button(/Imprimer malgré/).isVisible()) await button(/Imprimer malgré/).click();
  const link = page.getByRole("link", {name: "Télécharger le PDF"});
  await expect(link).toBeVisible({timeout: 60000});
  result.pdfReadyMs = Date.now() - start;
  const download = page.waitForEvent("download");
  await link.click();
  await (await download).saveAs(path.join(root, "printed.pdf"));
}
