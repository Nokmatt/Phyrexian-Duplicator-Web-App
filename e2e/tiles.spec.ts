import { expect, type Page, test } from "@playwright/test";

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
  const base = { id: name, name, set: "cmm", collector_number: "1", lang: "en" };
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
    const gap = await page.evaluate(() => {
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
    expect(gap, `${width} px`).toBeLessThanOrEqual(1);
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
