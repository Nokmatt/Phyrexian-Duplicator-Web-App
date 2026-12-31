import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const NAMES = [
  "Sol Ring",
  "Opt",
  "Malakir Rebirth",
  "Duress",
  "Island",
  "Swamp",
  "Ponder",
  "Shock",
];
const image = (name: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(name)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(name)}.png`,
});
const raw = (name: string) => ({
  id: name,
  name: name === "Malakir Rebirth" ? "Malakir Rebirth // Malakir Mire" : name,
  set: "cmm",
  collector_number: String(NAMES.indexOf(name) + 1),
  lang: "fr",
  type_line: "Artifact",
  image_status: name === "Opt" ? "lowres" : "highres_scan",
  ...(name === "Malakir Rebirth"
    ? {
        card_faces: ["Malakir Rebirth", "Malakir Mire"].map((face) => ({
          name: face,
          mana_cost: "{B}",
          image_uris: image(face),
        })),
      }
    : { mana_cost: "{1}{U}", image_uris: image(name) }),
});

async function prepare(page: Page) {
  await page.route("https://api.scryfall.com/**", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ status: 404, json: {} });
    const { identifiers } = route.request().postDataJSON() as { identifiers: { name: string }[] };
    return route.fulfill({
      json: { data: identifiers.map(({ name }) => raw(name)), not_found: [] },
    });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/portrait.png" }),
  );
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(NAMES.map((name) => `2 ${name}`).join("\n"));
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByText("16 cartes au total")).toBeVisible();
}

const view = (page: Page) => page.getByLabel("Affichage");
const tile = (page: Page, name: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: `Agrandir ${name}` }) });
/** Combien de cartes sur la première rangée. */
const columns = (page: Page) =>
  page.getByRole("button", { name: /^Agrandir / }).evaluateAll((buttons) => {
    const tops = buttons.map((button) => Math.round(button.getBoundingClientRect().top));
    return tops.filter((top) => top === tops[0]).length;
  });

test("Affichage E1+E2+E4 : quatre affichages, gardés après un rechargement", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page);
  await expect(view(page)).toHaveValue("normal");
  await expect(view(page).getByRole("option")).toHaveText([
    "Grandes images",
    "Images",
    "Petites images",
    "Lignes",
  ]);
  const normal = await columns(page);
  await view(page).selectOption("Grandes images");
  expect(await columns(page)).toBeLessThan(normal);
  await view(page).selectOption("Petites images");
  expect(await columns(page)).toBeGreaterThan(normal);
  // L'édition se lit en entier, même à côté de « Flou ».
  const edition = tile(page, "Opt").getByText("CMM 2 · FR");
  await expect(tile(page, "Opt")).toContainText("Flou");
  expect(await edition.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  await page.reload();
  await expect(view(page)).toHaveValue("small");
  await page.evaluate(() => localStorage.setItem("phyrexian-foundry:view", "tableau"));
  await page.reload();
  await expect(view(page)).toHaveValue("normal");
});

test("Affichage E3+E5 : en lignes, chaque carte garde ses détails et ses actions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page);
  await view(page).selectOption("Lignes");
  const ring = tile(page, "Sol Ring");
  await expect(ring).toContainText("CMM 1 · FR");
  await expect(ring).toContainText("194 DPI");
  expect((await ring.boundingBox())?.height).toBeLessThan(110);
  await expect(tile(page, "Malakir Rebirth").getByRole("img", { name: /^Malakir/ })).toHaveCount(2);

  await ring.getByRole("textbox").fill("5");
  await ring.getByRole("textbox").press("Enter");
  await expect(page.getByText("19 cartes au total")).toBeVisible();
  await page.getByRole("button", { name: "Agrandir Malakir Mire" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await ring.getByRole("button", { name: /Supprimer/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(ring).toHaveCount(0);
});

for (const width of [320, 1440])
  for (const name of ["Grandes images", "Petites images", "Lignes"])
    test(`Affichage E2 : « ${name} » à ${width} px, sans débordement ni défaut axe`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await prepare(page);
      await view(page).selectOption(name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      // Dans chaque carte, le compteur ne recouvre ni l'édition ni la netteté.
      for (const card of ["Sol Ring", "Malakir Rebirth"]) {
        // La taille ne se mesure qu'à l'approche de l'écran.
        await tile(page, card).scrollIntoViewIfNeeded();
        await expect(tile(page, card)).toContainText("194 DPI");
        const counter = await tile(page, card)
          .getByRole("button", { name: /^Diminuer la quantité de/ })
          .boundingBox();
        const quality = await tile(page, card).getByText("194 DPI").first().boundingBox();
        if (!counter || !quality) throw new Error("détail absent");
        const apart =
          quality.x + quality.width <= counter.x || quality.y + quality.height <= counter.y + 1;
        expect(apart, card).toBe(true);
      }
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations).toEqual([]);
    });
