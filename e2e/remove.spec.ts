import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const images = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(id)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(id)}.png`,
});

function rawCard(name: string, set = "cmm", number = "1") {
  return {
    id: `${name}-${set}-${number}`,
    name,
    set,
    collector_number: number,
    lang: "en",
    image_uris: images(`${name}-${set}-${number}`),
  };
}

async function mockScryfall(page: Page) {
  await page.route("https://api.scryfall.com/**", async (route) => {
    if (route.request().url().includes("/search")) {
      const q = new URL(route.request().url()).searchParams.get("q") ?? "";
      return route.fulfill({
        status: 200,
        json: { data: q.includes("Sol Ring") ? [rawCard("Sol Ring")] : [] },
      });
    }
    const { identifiers } = route.request().postDataJSON() as {
      identifiers: Array<{ name?: string; set?: string; collector_number?: string }>;
    };
    const data = identifiers.map((identifier) =>
      rawCard(
        identifier.name ?? "Sol Ring",
        identifier.set ?? "cmm",
        identifier.collector_number ?? "1",
      ),
    );
    return route.fulfill({ json: { data, not_found: [] } });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
}

const list = (page: Page) => page.getByLabel("Liste de cartes");
const prepareButton = (page: Page) => page.getByRole("button", { name: "Préparer les visuels" });
const status = (page: Page) => page.getByRole("status").first();
const remove = (page: Page, name: string) =>
  page.getByRole("button", { name: `Supprimer ${name}` });
const increase = (page: Page, name: string) =>
  page.getByRole("button", { name: `Augmenter la quantité de ${name}` });
const quantityInput = (page: Page, name: string) =>
  page.getByRole("textbox", { name: `Quantité de ${name}` });

const THREE = "2 Sol Ring\n1 Island\n3 Lightning Bolt";

async function prepare(page: Page, text: string) {
  await page.goto("/");
  await list(page).fill(text);
  await prepareButton(page).click();
  await expect(status(page)).not.toHaveText("");
}

const question = (page: Page, name: string) =>
  page.getByRole("dialog", { name: `Supprimer ${name}` });

async function confirmRemove(page: Page, name: string) {
  await remove(page, name).click();
  await expect(question(page, name)).toContainText(`Supprimer ${name} de la préparation ?`);
  await question(page, name).getByRole("button", { name: "Supprimer", exact: true }).click();
  await expect(question(page, name)).toHaveCount(0);
}

test("E1 : chaque carte a un bouton Supprimer, d'au moins 40 px au toucher", async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    locale: "fr-FR",
    viewport: { width: 390, height: 800 },
  });
  const page = await context.newPage();
  await mockScryfall(page);
  await prepare(page, THREE);
  for (const name of ["Sol Ring", "Island", "Lightning Bolt"]) {
    const box = await remove(page, name).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(40);
    expect(box?.height).toBeGreaterThanOrEqual(40);
  }
  await context.close();
});

test("E1 : le bouton est à gauche du compteur, et tout en bas à droite de la fenêtre", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, THREE);
  const left = await remove(page, "Island").boundingBox();
  const minus = await page
    .getByRole("button", { name: "Diminuer la quantité de Island" })
    .boundingBox();
  if (!left || !minus) throw new Error("bouton absent");
  expect(left.x + left.width).toBeLessThanOrEqual(minus.x + 1);
  expect(Math.abs(left.y + left.height / 2 - minus.y - minus.height / 2)).toBeLessThan(3);

  await page.getByRole("button", { name: "Agrandir Island" }).click();
  const gallery = page.getByRole("dialog", { name: "Island", exact: true });
  const button = await gallery.getByRole("button", { name: "Supprimer Island" }).boundingBox();
  const next = await gallery.getByRole("button", { name: "Appliquer et suivante" }).boundingBox();
  const box = await gallery.boundingBox();
  if (!button || !next || !box) throw new Error("fenêtre incomplète");
  expect(button.x).toBeGreaterThanOrEqual(next.x + next.width);
  expect(box.x + box.width - button.x - button.width).toBeLessThan(40);
  expect(box.y + box.height - button.y - button.height).toBeLessThan(40);
});

test("E2 : Annuler a le focus et Échap annule sans supprimer", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, THREE);
  await remove(page, "Island").click();
  await expect(page.getByRole("button", { name: "Annuler" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(question(page, "Island")).toHaveCount(0);
  await expect(remove(page, "Island")).toBeFocused();
  await expect(list(page)).toHaveValue(THREE);
});

test("E2/E3 : dans la fenêtre des visuels, Échap ne ferme que la question, confirmer ferme tout", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, THREE);
  await page.getByRole("button", { name: "Agrandir Island" }).click();
  const gallery = page.getByRole("dialog", { name: "Island", exact: true });
  await gallery.getByRole("button", { name: "Supprimer Island" }).click();
  await page.keyboard.press("Escape");
  await expect(question(page, "Island")).toHaveCount(0);
  await expect(gallery).toBeVisible();
  await gallery.getByRole("button", { name: "Supprimer Island" }).click();
  await question(page, "Island").getByRole("button", { name: "Supprimer", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(list(page)).toHaveValue("2 Sol Ring\n3 Lightning Bolt");
  await expect(increase(page, "Lightning Bolt")).toBeFocused();
});

test("E4 : supprimer pendant la préparation ne mélange pas les cartes", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, THREE);
  await expect(status(page)).toHaveText("6 cartes prêtes");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("https://api.scryfall.com/cards/collection", async (route) => {
    await held;
    await route.fallback();
  });
  await list(page).fill(`${THREE}\n1 Forest`);
  await prepareButton(page).click();
  await confirmRemove(page, "Sol Ring");
  release();
  await expect(status(page)).toHaveText("5 cartes prêtes");
  await expect(list(page)).toHaveValue("1 Island\n3 Lightning Bolt\n1 Forest");
  for (const [name, quantity] of [
    ["Island", "1"],
    ["Lightning Bolt", "3"],
    ["Forest", "1"],
  ] as const)
    await expect(quantityInput(page, name)).toHaveValue(quantity);
});

test("E7 : à 0, la carte garde sa place et son visuel, sans compter ni s'imprimer", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, THREE);
  await quantityInput(page, "Island").fill("0");
  await quantityInput(page, "Island").press("Enter");
  await expect(status(page)).toHaveText("5 cartes prêtes");
  const names = page.getByRole("button", { name: /^Agrandir/ });
  await expect(names).toHaveCount(3);
  await expect(names.nth(1)).toHaveAccessibleName("Agrandir Island");
  await expect(page.getByText("Non imprimée")).toHaveCount(1);
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Non imprimée")).toHaveCount(1);
  await names.nth(1).click();
  await expect(page.getByRole("dialog", { name: "Island", exact: true })).toBeVisible();
});

test("E2 : la question tient à 320 px et passe axe", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await mockScryfall(page);
  await prepare(page, THREE);
  await remove(page, "Lightning Bolt").click();
  await expect(question(page, "Lightning Bolt")).toBeInViewport({ ratio: 1 });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("E3/E4 : confirmer retire la carte et sa ligne, préparer de nouveau ne la fait pas revenir", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, THREE);
  await confirmRemove(page, "Island");
  await expect(remove(page, "Island")).toHaveCount(0);
  await expect(list(page)).toHaveValue("2 Sol Ring\n3 Lightning Bolt");
  await expect(status(page)).toHaveText("5 cartes prêtes");
  await expect(increase(page, "Lightning Bolt")).toBeFocused();
  await prepareButton(page).click();
  await expect(remove(page, "Island")).toHaveCount(0);
  await expect(quantityInput(page, "Sol Ring")).toHaveValue("2");
  await expect(quantityInput(page, "Lightning Bolt")).toHaveValue("3");
  await page.reload();
  await expect(remove(page, "Island")).toHaveCount(0);
  await expect(list(page)).toHaveValue("2 Sol Ring\n3 Lightning Bolt");
});

test("E9 : la suppression de la dernière carte donne le focus à la précédente", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, THREE);
  await confirmRemove(page, "Lightning Bolt");
  await expect(increase(page, "Island")).toBeFocused();
});

test("E9 : la suppression de la seule carte donne le focus au champ", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "2 Sol Ring");
  await confirmRemove(page, "Sol Ring");
  await expect(list(page)).toHaveValue("");
  await expect(list(page)).toBeFocused();
});

test("E5 : liste modifiée sans préparer, seule la ligne identique est retirée", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, THREE);
  await list(page).fill("2 Sol Ring\n1 Island\n9 Island\n3 Lightning Bolt");
  await confirmRemove(page, "Island");
  await expect(list(page)).toHaveValue("2 Sol Ring\n9 Island\n3 Lightning Bolt");
  await expect(remove(page, "Island")).toHaveCount(0);
});
