import { expect, test } from "@playwright/test";

// Une vraie barre de défilement, à tirer à la souris : le navigateur des essais la cache sinon.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const rawCard = (set: string, setName: string) => ({
  id: `sol-ring-${set}`,
  oracle_id: "sol-ring",
  name: "Sol Ring",
  set,
  set_name: setName,
  collector_number: "1",
  lang: "en",
  type_line: "Artifact",
  image_uris: {
    normal: `https://cards.scryfall.io/normal/${set}.jpg`,
    png: `https://cards.scryfall.io/png/${set}.png`,
  },
});
const SETS = Array.from({ length: 40 }, (_, index) =>
  rawCard(`s${String(index).padStart(2, "0")}`, `Extension ${String(index).padStart(2, "0")}`),
);

test("extensions : la barre de défilement se tire sans fermer la liste, l'entonnoir retire le filtre", async ({
  page,
  browserName,
}) => {
  await page.route("https://api.scryfall.com/**", (route) =>
    route.fulfill({
      json: route.request().url().includes("/search")
        ? { data: route.request().url().includes("digital") ? SETS : [] }
        : { data: [SETS[0]], not_found: [] },
    }),
  );
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill("1 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await page
    .getByRole("button", { name: /Sol Ring/ })
    .first()
    .click();
  const d = page.getByRole("dialog");
  await expect(d.getByRole("status")).toHaveText("40 visuels");
  const opener = d.getByRole("button", { name: /^Extension/ });
  const list = d.getByRole("listbox");
  const field = d.getByRole("combobox", { name: "Nom, code ou numéro" });
  const clear = d.getByRole("button", { name: "Retirer le filtre d'extension" });
  await opener.click();
  await expect(clear).toHaveCount(0);

  const box = await list.boundingBox();
  if (!box) throw new Error("liste absente");
  const bar = await list.evaluate(
    (element) => (element as HTMLElement).offsetWidth - element.clientWidth,
  );
  // Safari et Firefox posent parfois leur barre par-dessus la liste : rien à tirer à côté.
  if (browserName === "chromium") expect(bar).toBeGreaterThan(0);
  if (bar > 0) {
    const x = box.x + box.width - bar / 2;
    await page.mouse.move(x, box.y + 24);
    await page.mouse.down();
    await page.mouse.move(x, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(list).toBeVisible();
    expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
  }
  await expect(field).toBeFocused();

  // Le filtre s'efface depuis la recherche, sans toucher aux autres filtres.
  await field.fill("s07");
  await page.keyboard.press("Enter");
  await expect(d.getByRole("status")).toHaveText("1 visuel sur 40");
  await d.getByLabel("Langue").selectOption("en");
  await opener.click();
  await field.fill("s0");
  await clear.click();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await expect(list.getByRole("option")).toHaveCount(41);
  await expect(d.getByRole("status")).toHaveText("40 visuels sur 40");
  await expect(d.getByLabel("Langue")).toHaveValue("en");
  await expect(clear).toHaveCount(0);

  // Et depuis la liste fermée, en un clic.
  await field.fill("s07");
  await page.keyboard.press("Enter");
  await clear.click();
  await expect(d.getByRole("status")).toHaveText("40 visuels sur 40");
  await expect(opener).toHaveAccessibleName("Extension Toutes");
});
