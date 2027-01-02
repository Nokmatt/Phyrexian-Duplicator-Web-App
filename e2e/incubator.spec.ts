import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { PDFDocument } from "@cantoo/pdf-lib";
import { expect, type Page, test } from "@playwright/test";
import { chooseArt, keepUnfolded } from "./editor.ts";

const IMAGE = "tests/fixtures/card.png";
/** L'illustration de la carte dessinée. */
const ART = 'input[type=file][aria-label="Choisir l\'illustration"]';

/** Aucune carte de ces essais n'existe chez Scryfall : le moindre appel est une erreur. */
async function refuseNetwork(page: Page) {
  await keepUnfolded(page);
  const calls: string[] = [];
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) => {
    calls.push(route.request().url());
    return route.fulfill({ status: 404, json: {} });
  });
  return calls;
}

const choose = (page: Page, name: string) =>
  page.locator(`input[type=file][aria-label="Choisir une image : ${name}"]`);

async function openImageForm(page: Page) {
  await page.goto("/incubator");
  await page.getByText("Partir d'une image").click();
}

async function fill(page: Page, name: string) {
  await openImageForm(page);
  await choose(page, "Image de la carte").setInputFiles(IMAGE);
  await page.getByLabel("Nom", { exact: true }).fill(name);
}

test("54 E1+E2 : une carte à soi entre dans le deck, survit au rechargement et s'imprime", async ({
  page,
}) => {
  const calls = await refuseNetwork(page);
  await fill(page, "Chirurgien gobelin");
  await page.getByLabel("Quantité").fill("2");
  await expect(page.getByText(/DPI/).first()).toBeVisible();
  await page.getByRole("button", { name: "Ajouter une carte personnalisée" }).click();
  await expect(page.getByText("2 × Chirurgien gobelin dans le deck.")).toBeVisible();

  await page.getByRole("link", { name: "Voir le deck" }).click();
  const image = page.getByRole("img", { name: "Chirurgien gobelin" });
  await expect(image).toBeVisible();
  await page.reload();
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((each: HTMLImageElement) => each.naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.getByText("Carte à toi")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Créatures/ })).toBeVisible();

  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  const pdf = await PDFDocument.load(await readFile(await (await waiting).path()));
  expect(pdf.getPageCount()).toBe(1);
  expect(calls.filter((url) => !url.includes("backs.scryfall.io"))).toEqual([]);
});

test("54 E3 : deux faces, et une phrase claire quand il manque quelque chose", async ({ page }) => {
  await refuseNetwork(page);
  await openImageForm(page);
  const add = page.getByRole("button", { name: "Ajouter une carte personnalisée" });
  await add.click();
  await expect(page.getByRole("alert")).toHaveText("Donne un nom à la carte.");
  await page.getByLabel("Nom", { exact: true }).fill("Loup [test]");
  await add.click();
  await expect(page.getByRole("alert")).toContainText("retire les crochets");
  await page.getByLabel("Nom", { exact: true }).fill("Loup");
  await page.getByText("Deux faces").click();
  await choose(page, "Recto").setInputFiles(IMAGE);
  await add.click();
  await expect(page.getByRole("alert")).toHaveText("Choisis l'image de chaque face.");
  await choose(page, "Verso").setInputFiles("package.json");
  await expect(page.getByRole("alert")).toContainText("Cette image ne s'ouvre pas");
  await choose(page, "Verso").setInputFiles(IMAGE);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await add.click();
  await page.getByRole("link", { name: "Voir le deck" }).click();
  await expect(page.getByRole("img", { name: "Loup" })).toHaveCount(2);
});

test("82 : garder la carte juste après avoir choisi son image attend la fin de la lecture", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const read = window.createImageBitmap;
    window.createImageBitmap = async (...args: unknown[]) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      return Reflect.apply(read, window, args);
    };
  });
  await refuseNetwork(page);
  await page.goto("/incubator");
  await page.getByText("Partir d'une image").click();
  await page.getByLabel("Nom", { exact: true }).fill("Dragon");
  await choose(page, "Image de la carte").setInputFiles(IMAGE);
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  await expect(page.getByRole("heading", { name: "Dragon" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("54 E4 : gardée sans l'ajouter, ajoutée plus tard, puis supprimée après confirmation", async ({
  page,
}) => {
  await refuseNetwork(page);
  await fill(page, "Dragon à moi");
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  await expect(page.getByText("Dragon à moi est dans tes cartes.")).toBeVisible();
  await page.reload();
  const mine = page.getByRole("heading", { name: "Dragon à moi" });
  await expect(mine).toBeVisible();
  await page.getByRole("button", { name: "Ajouter au deck : Dragon à moi" }).click();
  await expect(page.getByText("1 × Dragon à moi dans le deck.")).toBeVisible();

  await page.getByRole("button", { name: "Supprimer Dragon à moi de tes cartes" }).click();
  const question = page.getByRole("dialog");
  await expect(question).toContainText("n'auront plus son image");
  await question.getByRole("button", { name: "Annuler" }).click();
  await expect(mine).toBeVisible();
  await page.getByRole("button", { name: "Supprimer Dragon à moi de tes cartes" }).click();
  await question.getByRole("button", { name: "Supprimer" }).click();
  await expect(mine).toHaveCount(0);

  // Le PDF s'arrête en nommant la carte, plutôt que de sortir une case vide.
  await page.getByRole("link", { name: "Duplicator", exact: true }).click();
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  await expect(
    page
      .getByText(/Dragon à moi/)
      .filter({ hasText: "image" })
      .first(),
  ).toBeVisible();
});

test("54 E5 : un deck exporté emporte ses cartes à soi sur un autre appareil", async ({
  page,
  browser,
}) => {
  await refuseNetwork(page);
  await fill(page, "Chirurgien gobelin");
  await page.getByRole("button", { name: "Ajouter une carte personnalisée" }).click();
  await expect(page.getByText("1 × Chirurgien gobelin dans le deck.")).toBeVisible();
  await page.getByRole("link", { name: "Vault" }).click();
  await page.getByRole("button", { name: "Enregistrer le deck" }).click();
  await page.getByLabel("Nom du deck").fill("Essai");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Essai" })).toBeVisible();
  await page.getByRole("button", { name: /Plus d'actions|Autres actions/ }).click();
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: /Exporter/ }).click();
  const file = await (await waiting).path();

  const other = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  await refuseNetwork(other);
  await other.goto("/library");
  await other.locator("input[type=file]").setInputFiles({
    name: "Essai.json",
    mimeType: "application/json",
    buffer: await readFile(file),
  });
  await expect(other.getByRole("heading", { name: "Essai" })).toBeVisible();
  await other.goto("/incubator");
  await expect(other.getByRole("heading", { name: "Chirurgien gobelin" })).toBeVisible();
  await other.context().close();
});

for (const width of [320, 1280])
  test(`54 E6 : Incubator sans débordement ni défaut d'accessibilité à ${width} px`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 800 });
    await refuseNetwork(page);
    await fill(page, "Dragon");
    await page.getByText("Deux faces").click();
    await choose(page, "Verso").setInputFiles(IMAGE);
    await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
    await expect(page.getByRole("heading", { name: "Dragon" })).toBeVisible();
    await choose(page, "Image de la carte").setInputFiles(IMAGE);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: `test-results/incubator-${width}.png`, fullPage: true });
  });

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
/** La couleur d'un point de la carte, en unités de la scène. */
const pixel = (page: Page, x: number, y: number) =>
  page
    .getByRole("img", { name: /^Aperçu/ })
    .evaluate(
      (canvas, at) =>
        [
          ...((canvas as HTMLCanvasElement)
            .getContext("2d")
            ?.getImageData(at[0] / 2, at[1] / 2, 1, 1).data ?? []),
        ].slice(0, 3),
      [x, y] as const,
    );

async function draw(page: Page) {
  await page.goto("/incubator");
  await field(page, "Nom").fill("Chirurgienne gobeline");
  await field(page, "Coût de mana").fill("2rr");
  await field(page, "Ligne de type").fill("Créature légendaire : gobelin et clerc");
  await field(page, "Texte de règles").fill(
    "Célérité (Cette créature peut attaquer dès qu'elle arrive.)\n{2}{R}, {T} : la chirurgienne inflige 2 blessures à n'importe quelle cible. Œuvre à contrecœur.",
  );
  await field(page, "Texte d'ambiance").fill("« Ça piquera un peu. »");
  await field(page, "Force et endurance").fill("3/2");
  await field(page, "Artiste").fill("Essai");
}

test("55 E1+E2 : la carte dessinée suit les réglages, puis entre dans le deck en 1500 × 2100", async ({
  page,
}) => {
  await refuseNetwork(page);
  await draw(page);
  // Le cadre est rouge, comme le coût.
  await expect
    .poll(async () => {
      const [red = 0, green = 0, blue = 0] = await pixel(page, 75, 400);
      return red > green * 1.8 && red > blue * 1.8;
    })
    .toBe(true);
  await page.getByText("Bleu", { exact: true }).click();
  await expect
    .poll(async () => {
      const [red = 0, , blue = 0] = await pixel(page, 75, 400);
      return blue > red * 1.5;
    })
    .toBe(true);
  await expect(page.getByRole("list", { name: "À vérifier" })).toHaveCount(0);

  await page.getByRole("button", { name: "Ajouter une carte personnalisée" }).click();
  await page.getByRole("link", { name: "Voir le deck" }).click();
  await expect(page.getByRole("img", { name: "Chirurgienne gobeline" })).toBeVisible();
  await expect(page.getByText("1500 × 2100 px").first()).toBeVisible();
});

test("55 E3 : annuler, rétablir, et retrouver son brouillon après un rechargement", async ({
  page,
}) => {
  await refuseNetwork(page);
  await draw(page);
  await field(page, "Opacité des fonds de texte").fill("40");
  await page.getByText("Grande illustration").click();
  const full = page.getByRole("radio", { name: "Grande illustration" });
  const veil = field(page, "Opacité des fonds de texte");
  await page.keyboard.press("Control+z");
  await expect(full).not.toBeChecked();
  await page.keyboard.press("Control+z");
  await expect(veil).toHaveValue("85");
  await page.keyboard.press("Control+y");
  await expect(veil).toHaveValue("40");
  await page.getByRole("button", { name: "Annuler" }).click();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(field(page, "Artiste")).toHaveValue("");
  await page.getByRole("button", { name: "Rétablir" }).click();
  await expect(field(page, "Artiste")).toHaveValue("Essai");

  await page.waitForTimeout(600);
  await page.reload();
  await expect(field(page, "Nom")).toHaveValue("Chirurgienne gobeline");
  await expect(field(page, "Artiste")).toHaveValue("Essai");
  await page.getByRole("button", { name: "Vider" }).click();
  await expect(field(page, "Nom")).toHaveValue("");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(field(page, "Nom")).toHaveValue("Chirurgienne gobeline");
});

test("55 E4 : l'illustration se déplace à la souris, et sa vraie netteté est annoncée", async ({
  page,
}) => {
  await refuseNetwork(page);
  await page.goto("/incubator");
  await page.locator(ART).setInputFiles(IMAGE);
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  await expect(page.getByRole("list", { name: "À vérifier" })).toContainText("floue");
  await chooseArt(page);
  await field(page, "Zoom").fill("2");
  const canvas = page.getByRole("img", { name: /^Aperçu/ });
  const before = await pixel(page, 750, 600);
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Pas d'aperçu");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 3 + 40, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => pixel(page, 750, 600)).not.toEqual(before);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect.poll(() => pixel(page, 750, 600)).toEqual(before);
});

test("73 E1 : une grande illustration se dézoome sous 100 %, sans laisser de vide", async ({
  page,
}) => {
  await refuseNetwork(page);
  await page.goto("/incubator");
  await page.locator(ART).setInputFiles(IMAGE);
  await page.getByText("Grande illustration").click();
  await chooseArt(page);
  const zoom = field(page, "Zoom");
  await expect(zoom).toHaveAttribute("min", "0.3");
  const corner = () => pixel(page, 100, 1000);
  const before = await corner();
  await zoom.fill("0.4");
  await expect(zoom).toHaveAttribute("aria-valuetext", "40 %");
  await expect.poll(corner).not.toEqual(before);
  // Autour de l'image, son prolongement flou, et non le noir du bord.
  const edge = await pixel(page, 20, 1000);
  expect(await corner()).not.toEqual(edge);
  await page.waitForTimeout(600);
  await page.reload();
  await chooseArt(page);
  await expect(zoom).toHaveValue("0.4");
});

test("75 E1 : la carte se voit en grand, telle qu'elle s'imprimera", async ({ page }) => {
  await refuseNetwork(page);
  await page.goto("/incubator");
  await field(page, "Nom").fill("Essai");
  await page.getByRole("button", { name: "Agrandir l'aperçu" }).click();
  const large = page.getByRole("dialog").getByRole("img");
  await expect(large).toBeVisible();
  expect(await large.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1500);
  const box = await large.boundingBox();
  expect(box?.height).toBeGreaterThan(500);
  expect(box?.height).toBeLessThan(page.viewportSize()?.height ?? 0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("55 E5 : ce qui ne tient pas est signalé, jamais coupé en silence", async ({ page }) => {
  await refuseNetwork(page);
  await page.goto("/incubator");
  const list = page.getByRole("list", { name: "À vérifier" });
  await field(page, "Coût de mana").fill("2é");
  await expect(list).toContainText("Ce coût de mana ne se lit pas");
  await field(page, "Coût de mana").fill("2");
  await expect(list).toHaveCount(0);
  await field(page, "Texte de règles").fill("{ABC} ".repeat(3) + "mot ".repeat(350));
  await expect(list).toContainText("Sans dessin, écrit tel quel : {ABC}.");
  await expect(list).toContainText("ne tient pas dans son cadre");
});

test("55 E6 : une carte gardée se reprend, et l'ancienne version reste", async ({
  page,
  browserName,
}) => {
  await refuseNetwork(page);
  await draw(page);
  await page.locator(ART).setInputFiles(IMAGE);
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  const start = Date.now();
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  // Assez long pour mesurer la vraie durée dans Safari, lent sur GitHub.
  const kept = page.getByText("Chirurgienne gobeline est dans tes cartes.");
  await expect(kept).toBeVisible({ timeout: 20_000 });
  // GitHub affiche cette ligne parmi les résultats.
  if (process.env.CI)
    console.log(`\n::notice::Carte gardée en ${Date.now() - start} ms, ${browserName}`);
  await expect(field(page, "Nom")).toHaveValue("");
  await page.getByRole("button", { name: "Modifier Chirurgienne gobeline" }).click();
  await expect(field(page, "Coût de mana")).toHaveValue("2rr");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  await field(page, "Nom").fill("Chirurgienne, version 2");
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  await expect(page.getByRole("heading", { name: "Chirurgienne, version 2" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Chirurgienne gobeline" })).toBeVisible();
});

for (const width of [320, 1280])
  test(`55 E7 : l'éditeur sans débordement ni défaut d'accessibilité à ${width} px`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 800 });
    await refuseNetwork(page);
    await draw(page);
    await page.locator(ART).setInputFiles(IMAGE);
    await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: `test-results/editor-${width}.png`, fullPage: true });
  });

test("77 : garder une carte demande au navigateur de ne jamais l'effacer", async ({ page }) => {
  await refuseNetwork(page);
  await page.addInitScript(() => {
    StorageManager.prototype.persist = async () => {
      document.documentElement.dataset.kept = "oui";
      return true;
    };
  });
  await page.goto("/incubator");
  await field(page, "Nom").fill("Essai");
  await expect(page.locator("html")).not.toHaveAttribute("data-kept");
  await page.getByRole("button", { name: "Garder sans l'ajouter" }).click();
  await expect(page.getByText("Essai est dans tes cartes.")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-kept", "oui");
});
