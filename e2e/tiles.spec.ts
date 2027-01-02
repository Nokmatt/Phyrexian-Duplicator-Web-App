import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

const LONG = "Asmoranomardicadaistinaculdacar and a very long name";
const image = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(id)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(id)}.png`,
});
const COSTS: Record<string, string | undefined> = {
  "Sol Ring": "{1}",
  Island: "",
  [LONG]: "{3}{B}{B}",
};

function rawCard(name: string) {
  const EDITION: Record<string, { set: string; collector_number: string; lang: string }> = {
    "Sol Ring": { set: "cmm", collector_number: "396", lang: "fr" },
    "Delver of Secrets": { set: "isd", collector_number: "60", lang: "en" },
  };
  const edition = name.startsWith("Fire")
    ? { set: "m11", collector_number: "42", lang: "en" }
    : EDITION[name];
  const base = { id: name, name, set: "cmm", collector_number: "1", lang: "en", ...edition };
  if (name.startsWith("Fire"))
    return {
      ...base,
      name: "Fire // Ice",
      image_uris: image(name),
      card_faces: [
        { name: "Fire", mana_cost: "{1}{R}" },
        { name: "Ice", mana_cost: "{1}{U}" },
      ],
    };
  if (name.startsWith("Delver"))
    return {
      ...base,
      name: "Delver of Secrets // Insectile Aberration",
      card_faces: [
        { name: "Delver of Secrets", mana_cost: "{U}", image_uris: image("front") },
        { name: "Insectile Aberration", mana_cost: "", image_uris: image("back") },
      ],
    };
  return { ...base, mana_cost: COSTS[name], image_uris: image(name) };
}

async function prepare(page: Page, names: string[]) {
  await page.route("https://api.scryfall.com/**", (route) => {
    if (route.request().url().includes("/search")) return route.fulfill({ json: { data: [] } });
    const { identifiers } = route.request().postDataJSON() as { identifiers: { name: string }[] };
    return route.fulfill({
      json: { data: identifiers.map(({ name }) => rawCard(name)), not_found: [] },
    });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(names.map((name) => `1 ${name}`).join("\n"));
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("status")).toContainText("prêtes");
}

test("images et compteurs restent alignés dans chaque rangée, même avec un nom long", async ({
  page,
}) => {
  await prepare(page, ["Sol Ring", LONG, "Island", "Delver of Secrets", "Fire // Ice", "Opt"]);
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 2400 });
    const gap = () =>
      page.evaluate(() => {
        const rows = new Map<number, { images: number[]; inputs: number[] }>();
        for (const tile of document.querySelectorAll("li:has(input)")) {
          const top = Math.round(tile.getBoundingClientRect().top);
          const row = rows.get(top) ?? { images: [], inputs: [] };
          rows.set(top, row);
          for (const img of tile.querySelectorAll('img:not([src^="/mana/"])'))
            row.images.push(img.getBoundingClientRect().top);
          for (const input of tile.querySelectorAll("input"))
            row.inputs.push(input.getBoundingClientRect().top);
        }
        const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
        return Math.max(...[...rows.values()].flatMap((r) => [spread(r.images), spread(r.inputs)]));
      });
    // Safari replace les vignettes un peu après le changement de taille.
    await expect.poll(gap, `${width} px`).toBeLessThanOrEqual(1);
  }
});

test("le coût de mana s'affiche et se lit, dans l'ordre imprimé", async ({ page }) => {
  await prepare(page, [LONG, "Island", "Delver of Secrets", "Fire // Ice", "Opt"]);
  const tile = (name: string) => page.getByRole("listitem").filter({ hasText: name });
  const cost = tile(LONG).getByRole("img", { name: "Coût : 3 génériques, noir, noir" });
  await expect(cost).toBeVisible();
  await expect
    .poll(() => cost.locator("img").evaluateAll((all) => all.map((i) => i.getAttribute("src"))))
    .toEqual(["/mana/3.svg", "/mana/B.svg", "/mana/B.svg"]);
  await expect(tile("Island").getByRole("img", { name: /^Coût/ })).toHaveCount(0);
  await expect(tile("Fire").getByRole("img", { name: /^Coût/ })).toHaveCount(2);
  await expect(tile("Delver").getByRole("img", { name: /^Coût/ })).toHaveCount(1);
  await expect(tile("Opt").getByRole("img", { name: /^Coût inconnu/ })).toHaveText("?");
});

test("une carte s'agrandit, tient à l'écran, se ferme et rend le focus", async ({ page }) => {
  await prepare(page, ["Sol Ring", "Delver of Secrets"]);
  const dialog = page.getByRole("dialog");
  const back = page.getByRole("button", { name: "Agrandir Insectile Aberration" });
  for (const size of [
    { width: 320, height: 568 },
    { width: 844, height: 390 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await back.focus();
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveAccessibleName("Delver of Secrets // Insectile Aberration");
    await expect(dialog.getByRole("button", { name: "Fermer" })).toBeFocused();
    const box = await dialog.boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size.height);
    const inside = await dialog.evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(inside).toBe(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(back).toBeFocused();
  }
  await page.getByRole("button", { name: "Agrandir Sol Ring" }).click();
  await expect(dialog).toHaveAccessibleName("Sol Ring");
  await page.mouse.click(5, 5);
  await expect(dialog).toHaveCount(0);
});

test("la souris sur une carte ne cache pas son image", async ({ page }) => {
  await prepare(page, ["Sol Ring", "Opt"]);
  const zoom = page.getByRole("button", { name: "Agrandir Sol Ring" });
  await zoom.hover();
  // Le fond changerait en fondu : attendre sa fin, sinon la couleur de départ suffirait à passer.
  await zoom.evaluate((button) =>
    Promise.all(button.getAnimations().map((animation) => animation.finished)),
  );
  expect(await zoom.evaluate((button) => getComputedStyle(button).backgroundColor)).toBe(
    "rgba(0, 0, 0, 0)",
  );
});

test("une carte rouverte aussitôt fermée reste ouverte", async ({ page }) => {
  await prepare(page, ["Sol Ring", "Opt"]);
  const open = page.getByRole("button", { name: "Agrandir Sol Ring" });
  await open.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // Dans le même instant : la fermeture n'est pas encore annoncée quand la carte est redemandée.
  await open.evaluate((button: HTMLButtonElement) => {
    document.querySelector("dialog")?.close();
    button.click();
  });
  await page.waitForTimeout(200);
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Sol Ring");
});

test("le commandant écrit dans la liste s'affiche, sinon rien n'est inventé", async ({ page }) => {
  await prepare(page, ["Sol Ring", "Opt"]);
  await expect(page.getByText("Commandant :")).toHaveCount(0);
  await page.getByLabel("Liste de cartes").fill("Commandant\n1 Atraxa\n\nDeck\n1 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByText("Commandant : Atraxa")).toBeVisible();
});

test("chaque vignette donne son édition, sans décaler la rangée", async ({ page }) => {
  for (const width of [320, 1440]) {
    await prepare(page, ["Sol Ring", "Fire // Ice", "Delver of Secrets"]);
    await page.setViewportSize({ width, height: 2400 });
    await expect(page.getByText("CMM 396 · FR")).toHaveCount(1);
    await expect(page.getByText("M11 42 · EN")).toHaveCount(1);
    await expect(page.getByText("ISD 60 · EN")).toHaveCount(1);
    const tops = async () =>
      page.evaluate(() =>
        [...document.querySelectorAll("li:has(input) input")].map((input) =>
          Math.round(input.getBoundingClientRect().top),
        ),
      );
    // Safari place les vignettes peu à peu : on part d'une rangée posée.
    let before = await tops();
    await expect
      .poll(async () => {
        const last = before;
        before = await tops();
        return before.join() === last.join();
      })
      .toBe(true);
    const quantity = page.locator("input#quantity-1");
    await quantity.fill("501");
    await quantity.press("Enter");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByText("CMM 396 · FR")).toHaveCount(0);
    await expect(page.getByText("M11 42 · EN")).toHaveCount(1);
    await expect.poll(tops).toEqual(before);
  }
});

/** Début d'un fichier PNG : la signature, puis la taille annoncée. */
function pngHeader(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  bytes.writeUInt32BE(0x89504e47, 0);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

test("chaque carte donne son DPI et sa taille, en jaune sous 200 DPI", async ({ page }) => {
  const ranges: (string | undefined)[] = [];
  await prepare(page, ["Opt", "Opt2"]);
  await page.route("https://cards.scryfall.io/png/**", (route) => {
    const url = route.request().url();
    // Les images de la première liste peuvent encore arriver ici : elles ne comptent pas.
    if (!url.includes("/Opt")) ranges.push(route.request().headers().range);
    if (url.includes("Island")) return route.fulfill({ status: 404 });
    // Une seule des deux faces de Delver est petite : c'est elle qui décide.
    const small = url.includes("Fire") || url.includes("back");
    return route.fulfill({
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
      body: small ? pngHeader(223, 310) : pngHeader(745, 1040),
    });
  });
  const names = ["Sol Ring", "Fire // Ice", "Delver of Secrets", "Island"];
  await page.getByLabel("Liste de cartes").fill(names.map((name) => `1 ${name}`).join("\n"));
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  const tile = (name: string) =>
    page.getByRole("listitem").filter({ has: page.getByRole("button", { name }) });
  const good = tile("Agrandir Sol Ring");
  await expect(good).toContainText("745 × 1040 px297 DPI");
  await expect(good).toContainText("CMM 396 · FRScryfall");
  await expect(good.locator("[data-level]")).toHaveAttribute("data-level", "good");
  for (const name of ["Agrandir Fire", "Agrandir Delver of Secrets"]) {
    await expect(tile(name).locator("[data-level]")).toHaveText("88 DPI");
    await expect(tile(name).locator("[data-level]")).toHaveAttribute("data-level", "low");
    await expect(tile(name)).toContainText("223 × 310 px");
  }
  await expect(tile("Agrandir Island")).toContainText("DPI ?");
  // Seul le début du fichier est demandé, jamais l'image entière.
  expect(new Set(ranges)).toEqual(new Set(["bytes=0-23"]));
});

/** « Blur… » est peu net ; sa galerie propose aussi un visuel net. */
async function prepareBlurry(page: Page, list: string) {
  const raw = (name: string, more: object = {}) => ({
    ...rawCard(name),
    oracle_id: `o-${name}`,
    released_at: "2020-01-01",
    image_status: name.startsWith("Blur") ? "lowres" : "highres_scan",
    ...more,
  });
  await page.route("https://api.scryfall.com/**", (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      const query = new URL(request.url()).searchParams.get("q") ?? "";
      const name = /oracleid:o-(Blur \w+)/.exec(query)?.[1];
      if (!name) return route.fulfill({ json: { data: [] } });
      const sharp = raw(name, {
        id: "sharp",
        set: "neo",
        image_status: "highres_scan",
        image_uris: image("sharp"),
      });
      return route.fulfill({ json: { data: [raw(name), sharp] } });
    }
    const { identifiers } = request.postDataJSON() as { identifiers: { name: string }[] };
    return route.fulfill({
      json: { data: identifiers.map(({ name }) => raw(name)), not_found: [] },
    });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(list);
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("status")).toContainText("prêtes");
}

const tiles = (page: Page) => page.locator("li:has(input)");
test("123 E1 : plus aucune mention de flou, les DPI et la taille suffisent", async ({ page }) => {
  await prepareBlurry(page, "2 Blur One\n1 Island\n1 Opt");
  await expect(tiles(page).first()).toContainText("DPI");
  await expect(page.getByText(/flou/i)).toHaveCount(0);
  await expect(page.getByTitle(/flou/i)).toHaveCount(0);
});

for (const theme of ["dark", "light"] as const)
  test(`123 : rangée alignée et accessible, thème ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await prepareBlurry(page, "2 Blur One\n1 Island\n1 Opt");
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 1200 });
      const tops = await tiles(page).evaluateAll((list) =>
        list.slice(0, 2).map((tile) => tile.querySelector("input")?.getBoundingClientRect().top),
      );
      expect(tops[0]).toBe(tops[1]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    }
  });

test("124 E1+E2 : au survol, la carte se voit en grand, et disparaît dès que la souris la quitte", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await prepareBlurry(page, "1 Blur One\n1 Island\n1 Opt");
  const preview = page.locator("[popover=manual]");
  const spot = async (image: Locator) => {
    await image.scrollIntoViewIfNeeded();
    const box = await image.boundingBox();
    if (!box) throw new Error("Pas d'image");
    return [box.x + box.width / 2, box.y + Math.min(box.height / 2, 200)] as const;
  };
  const [x, y] = await spot(page.getByRole("img", { name: "Island" }));
  await page.mouse.move(x, y);
  await expect(preview).toBeVisible();
  const box = await preview.boundingBox();
  if (!box) throw new Error("Pas d'aperçu");
  expect(box.width).toBeGreaterThan(300);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  expect(box.y + box.height).toBeLessThanOrEqual(900);
  await page.mouse.move(5, 5);
  await expect(preview).toHaveCount(0);

  // Dans la fenêtre des visuels aussi, devant elle ; le clic choisit toujours.
  await page.getByRole("button", { name: "Agrandir Blur One" }).click();
  await expect(preview).toHaveCount(0);
  const dialog = page.getByRole("dialog");
  const thumb = dialog.locator("label", { has: page.getByRole("radio", { name: /NEO/ }) });
  const [thumbX, thumbY] = await spot(thumb.locator("img"));
  await page.mouse.move(thumbX, thumbY);
  await expect(preview).toBeVisible();
  await page.mouse.down();
  await expect(preview).toHaveCount(0);
  await page.mouse.up();
  await expect(thumb.getByRole("radio")).toBeChecked();
});

const tileNames = (page: Page) =>
  tiles(page)
    .locator('img[alt]:not([alt=""]):not([src^="/mana/"])')
    .evaluateAll((images) => images.map((element) => element.getAttribute("alt")));

test("Chercher et trier E11+E12+E13 : la frappe filtre, l'ordre change, « Effacer » remontre tout", async ({
  page,
}) => {
  await prepare(page, ["Sol Ring", LONG, "Island", "Opt"]);
  const search = page.getByRole("searchbox", { name: "Chercher une carte" });
  const order = page.getByRole("combobox", { name: "Ordre des cartes" });
  await search.fill("sól r");
  await expect(tiles(page)).toHaveCount(1);
  await expect(page.getByText("1 carte visible")).toBeVisible();
  await search.fill("dragon");
  await expect(tiles(page)).toHaveCount(0);
  await expect(page.getByText("Aucune carte ne correspond.")).toBeVisible();
  // Chercher ne change pas ce qui s'imprime.
  await expect(page.getByText("4 cartes prêtes · 4 faces · 1 feuille A4")).toBeVisible();
  await page.getByRole("button", { name: "Effacer" }).click();
  await expect(search).toHaveValue("");
  await expect(tiles(page)).toHaveCount(4);

  await order.selectOption("Nom");
  expect(await tileNames(page)).toEqual([LONG, "Island", "Opt", "Sol Ring"]);
  await order.selectOption("Coût");
  expect((await tileNames(page)).slice(0, 3)).toEqual(["Island", "Sol Ring", LONG]);

  // La carte suivante est celle de l'écran, pas celle de la liste.
  await page.getByRole("button", { name: "Agrandir Island" }).click();
  await page.getByRole("button", { name: "Appliquer et suivante" }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Sol Ring");
});
