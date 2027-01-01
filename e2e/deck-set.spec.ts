import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const raw = (name: string, set: string, lang = "en") => ({
  id: `${name}-${set}-${lang}`,
  oracle_id: name,
  name,
  set,
  set_name: { new: "Nouvelle", mid: "Milieu", old: "Ancienne" }[set],
  collector_number: "1",
  lang,
  type_line: "Artifact",
  highres_image: true,
  image_uris: {
    normal: `https://cards.scryfall.io/normal/${name}-${set}-${lang}.jpg`,
    png: `https://cards.scryfall.io/png/${name}-${set}-${lang}.png`,
  },
});
/** « Alpha » et « Beta » sont dans Nouvelle, « Gamma » non. */
const PRINTINGS: Record<string, ReturnType<typeof raw>[]> = {
  Alpha: [raw("Alpha", "old"), raw("Alpha", "mid"), raw("Alpha", "new"), raw("Alpha", "new", "fr")],
  Beta: [raw("Beta", "old"), raw("Beta", "new")],
  Gamma: [raw("Gamma", "old"), raw("Gamma", "mid")],
};

/** `release` laisse répondre la recherche des éditions. */
async function mock(page: Page, isHeld = false) {
  let release = () => {};
  const free = isHeld ? new Promise<void>((resolve) => (release = resolve)) : Promise.resolve();
  await page.route("https://api.scryfall.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      const { identifiers } = request.postDataJSON() as { identifiers: { name: string }[] };
      return route.fulfill({
        json: {
          data: identifiers.flatMap(({ name }) => PRINTINGS[name]?.[0] ?? []),
          not_found: [],
        },
      });
    }
    const url = decodeURIComponent(request.url());
    if (!url.includes("digital")) return route.fulfill({ json: { data: [] } });
    await free;
    const name = Object.keys(PRINTINGS).find((each) => url.includes(each)) ?? "";
    return route.fulfill({ json: { data: PRINTINGS[name] ?? [] } });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
  return () => release();
}

async function prepare(page: Page, list: string) {
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(list);
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("button", { name: "Créer le PDF" })).toBeVisible();
}

const opener = (page: Page) => page.getByRole("button", { name: "Visuels de tout le deck" });
const panel = (page: Page) => page.getByRole("dialog", { name: "Visuels de tout le deck" });
const undo = (page: Page) => page.getByRole("button", { name: "Revenir aux visuels d'avant" });
const visuals = (page: Page) =>
  page
    .locator("li:has(input) img[height='680']")
    .evaluateAll((all) =>
      all.map((image) => (image as HTMLImageElement).src.split("/").pop()?.replace(/\..*/, "")),
    );
async function choose(page: Page, query: string) {
  const field = panel(page).getByRole("combobox");
  if (!(await field.isVisible()))
    await panel(page)
      .getByRole("button", { name: /^Extension/ })
      .click();
  await field.fill(query);
  await page.keyboard.press("Enter");
}
const BEFORE = ["Alpha-new-fr", "Beta-old-en", "Gamma-old-en"];

test("E1 à E3 et E5 : choisir au clavier, appliquer, puis revenir aux visuels d'avant", async ({
  page,
}) => {
  await mock(page);
  await prepare(page, "1 Alpha\n2 Beta\n1 Gamma");
  await expect.poll(() => visuals(page)).toEqual(BEFORE);
  await opener(page).click();
  await expect(panel(page).getByRole("button", { name: "Appliquer" })).toBeDisabled();
  await panel(page)
    .getByRole("button", { name: /^Extension/ })
    .click();
  // La plus fournie d'abord, avec son nombre de cartes, et pas de ligne « Toutes ».
  await expect(panel(page).getByRole("option")).toHaveText([
    "AncienneOLD · 3 cartes du deck",
    "MilieuMID · 2 cartes du deck",
    "NouvelleNEW · 2 cartes du deck",
  ]);
  await choose(page, "nouv");
  await expect(panel(page).getByRole("status")).toHaveText(
    "1 carte change de visuel, 2 cartes restent comme elles sont.",
  );
  expect((await new AxeBuilder({ page }).include("dialog").analyze()).violations).toEqual([]);
  await panel(page).getByRole("button", { name: "Appliquer" }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(opener(page)).toBeFocused();
  await expect.poll(() => visuals(page)).toEqual(["Alpha-new-fr", "Beta-new-en", "Gamma-old-en"]);

  await undo(page).click();
  await expect.poll(() => visuals(page)).toEqual(BEFORE);
  await expect(undo(page)).toHaveCount(0);

  // Le retour disparaît aussi à la prochaine préparation.
  await opener(page).click();
  await choose(page, "new");
  await panel(page).getByRole("button", { name: "Appliquer" }).click();
  await expect(undo(page)).toBeVisible();
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(undo(page)).toHaveCount(0);
});

test("E4, E6 et E7 : garder ou remplacer un choix, enchaîner deux extensions, supprimer puis revenir", async ({
  page,
}) => {
  await mock(page);
  await prepare(page, "1 Alpha\n1 Beta (OLD) 1\n1 Gamma");
  await expect.poll(() => visuals(page)).toEqual(BEFORE);
  await opener(page).click();
  await choose(page, "new");
  const status = panel(page).getByRole("status");
  await expect(status).toContainText("0 carte change");
  await expect(status).toContainText("1 visuel choisi à la main ou écrit dans la liste est gardé.");
  await expect(panel(page).getByRole("button", { name: "Appliquer" })).toBeDisabled();
  await panel(page).getByText("Garder mes choix").click();
  await expect(status).toContainText("sera remplacé");
  await panel(page).getByRole("button", { name: "Appliquer" }).click();
  await expect.poll(() => visuals(page)).toEqual(["Alpha-new-fr", "Beta-new-en", "Gamma-old-en"]);

  // « Alpha » n'a pas été choisie carte par carte : une autre extension la change sans demander.
  await opener(page).click();
  await choose(page, "mid");
  await expect(status).toContainText("2 cartes changent de visuel, 1 carte reste comme elle est.");
  await panel(page).getByRole("button", { name: "Appliquer" }).click();
  await expect.poll(() => visuals(page)).toEqual(["Alpha-mid-en", "Beta-new-en", "Gamma-mid-en"]);
  await page.getByRole("button", { name: "Augmenter la quantité de Gamma" }).click();

  await page.getByRole("button", { name: "Supprimer Alpha" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer", exact: true }).click();
  await undo(page).click();
  await expect.poll(() => visuals(page)).toEqual(["Beta-new-en", "Gamma-old-en"]);
  await expect(page.getByLabel(/quantité de Gamma/i).and(page.locator("input"))).toHaveValue("2");
});

test("E4 : un deck importé d'un site, avec ses éditions écrites, change sans réglage", async ({
  page,
}) => {
  await mock(page);
  await prepare(page, "1 Alpha (OLD) 1\n1 Beta (OLD) 1\n1 Gamma (OLD) 1");
  await opener(page).click();
  await choose(page, "new");
  await expect(panel(page).getByRole("status")).toHaveText(
    "2 cartes changent de visuel, 1 carte reste comme elle est.",
  );
  await panel(page).getByRole("button", { name: "Appliquer" }).click();
  await expect.poll(() => visuals(page)).toEqual(["Alpha-new-fr", "Beta-new-en", "Gamma-old-en"]);
});

test("E2 et E8 : la fenêtre dit que la recherche continue, puis la liste se remplit", async ({
  page,
}) => {
  const release = await mock(page, true);
  await prepare(page, "1 Alpha\n1 Beta");
  await opener(page).click();
  await expect(panel(page).getByText(/^Recherche des éditions : encore 2 cartes/)).toBeVisible();
  const random = panel(page).getByRole("button", { name: "Tout au hasard" });
  await expect(random).toBeDisabled();
  release();
  await expect(random).toBeEnabled();
  await expect(panel(page).getByText(/^Recherche des éditions/)).toHaveCount(0);
  await choose(page, "new");
  await expect(panel(page).getByRole("status")).toContainText("1 carte change");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect.poll(() => visuals(page)).toEqual(["Alpha-new-fr", "Beta-old-en"]);
});

test("un deck rechargé lit ses éditions à l'ouverture de la fenêtre, et tient à 320 px", async ({
  page,
}) => {
  await mock(page);
  await prepare(page, "1 Alpha\n1 Beta");
  // Le visuel français arrive après : recharger avant lui le perdrait.
  await expect.poll(() => visuals(page)).toEqual(BEFORE.slice(0, 2));
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  await opener(page).click();
  await choose(page, "new");
  await expect(panel(page).getByRole("status")).toContainText("1 carte change");
  await panel(page)
    .getByRole("button", { name: /^Extension/ })
    .click();
  const list = await panel(page).getByRole("listbox").boundingBox();
  if (!list) throw new Error("liste absente");
  expect(list.x).toBeGreaterThanOrEqual(0);
  expect(list.x + list.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("86 : « Tout au hasard » change chaque exemplaire, garde les choix, et se défait", async ({
  page,
}) => {
  await mock(page);
  await prepare(page, "1 Alpha\n1 Beta (OLD) 1\n2 Gamma");
  await expect.poll(() => visuals(page)).toEqual(BEFORE);
  await opener(page).click();
  await panel(page).getByRole("button", { name: "Tout au hasard" }).click();
  await expect(panel(page)).toHaveCount(0);
  // « Alpha » n'a qu'un visuel français, « Beta » est choisie dans la liste.
  await expect(page.getByText("2 visuels", { exact: false })).toBeVisible();
  expect((await visuals(page)).slice(0, 2)).toEqual(BEFORE.slice(0, 2));
  await undo(page).click();
  await expect.poll(() => visuals(page)).toEqual(BEFORE);
});

test("98 : une page endormie qui garde le tour de Scryfall ne bloque pas les autres", async ({
  page,
  context,
}) => {
  await mock(page);
  await prepare(page, "1 Alpha\n1 Beta");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  const asleep = await context.newPage();
  await asleep.goto("/");
  await asleep.evaluate(
    () =>
      new Promise<void>((held) => {
        void navigator.locks.request("scryfall", () => {
          held();
          return new Promise(() => {});
        });
      }),
  );
  await page.reload();
  await opener(page).click();
  await expect(panel(page).getByRole("button", { name: /^Extension/ })).toBeVisible({
    timeout: 9000,
  });
});
