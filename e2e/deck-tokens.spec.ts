import { expect, type Page, test } from "@playwright/test";

const TREASURE = "3c549374-6c37-42e0-8d88-a8555d46732d";
const MONARCH = "7c934091-1bc7-4458-acef-fdac62ec3df1";
const image = (name: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(name)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(name)}.png`,
});
const raw = (name: string, set: string, number: string, more: object = {}) => ({
  id: `${set}-${number}`,
  oracle_id: `o-${name}`,
  name,
  set,
  collector_number: number,
  lang: "fr",
  type_line: "Enchantment",
  image_status: "highres_scan",
  image_uris: image(name),
  ...more,
});
const treasure = raw("Treasure", "tcmm", "48", {
  oracle_id: TREASURE,
  lang: "en",
  layout: "token",
  type_line: "Token Artifact — Treasure",
});
const monarch = raw("The Monarch", "tmsc", "16", {
  oracle_id: MONARCH,
  lang: "en",
  layout: "token",
  type_line: "Card",
});
const part = (id: string, component: string, name: string, type_line: string) => ({
  id,
  component,
  name,
  type_line,
});
const dungeons = ["Dungeon of the Mad Mage", "Lost Mine of Phandelver", "Tomb of Annihilation"];
const CARDS = [
  raw("Dungeon Descent", "afr", "255", { oracle_text: "Venture into the dungeon." }),
  ...dungeons.map((name, index) =>
    raw(name, "tafr", String(index + 1), { layout: "dungeon", type_line: "Dungeon" }),
  ),
  raw("Smothering Tithe", "rna", "22", {
    all_parts: [part("tcmm-48", "token", "Treasure", "Token Artifact — Treasure")],
  }),
  raw("Palace Jailer", "cn2", "18", {
    all_parts: [part("tmsc-16", "combo_piece", "The Monarch", "Card")],
  }),
  raw("Opt", "xln", "65"),
  treasure,
  monarch,
];

type Identifier = {
  id?: string;
  oracle_id?: string;
  name?: string;
  set?: string;
  collector_number?: string;
};

async function prepare(page: Page, list: string, failToken = false) {
  const state = { isDown: false };
  await page.route("https://api.scryfall.com/**", (route) => {
    if (state.isDown) return route.fulfill({ status: 503, json: {} });
    if (route.request().method() === "GET") {
      const url = decodeURIComponent(route.request().url());
      return route.fulfill({
        json: { data: CARDS.filter(({ oracle_id }) => url.includes(oracle_id)) },
      });
    }
    const { identifiers } = route.request().postDataJSON() as { identifiers: Identifier[] };
    if (failToken && identifiers.some((i) => i.id === treasure.id)) {
      failToken = false;
      return route.fulfill({ status: 400, json: {} });
    }
    const data = identifiers.flatMap(
      ({ id, oracle_id, name, set, collector_number }) =>
        CARDS.find((card) =>
          id
            ? card.id === id
            : oracle_id
              ? card.oracle_id === oracle_id
              : set && collector_number
                ? card.set === set && card.collector_number === collector_number
                : card.name === name,
        ) ?? [],
    );
    return route.fulfill({ json: { data, not_found: [] } });
  });
  for (const origin of ["https://cards.scryfall.io/**", "https://media.wizards.com/**"])
    await page.route(origin, (route) => route.fulfill({ path: "tests/fixtures/card.jpg" }));
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill(list);
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("status").first()).toContainText(/cartes? prêtes?/);
  return state;
}

const add = (page: Page) => page.getByRole("button", { name: "Ajouter les jetons" });
const tile = (page: Page, name: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: `Agrandir ${name}` }) });

test("Jetons E1 à E6 : ajoutés une fois, en français si possible, le reste ne change pas", async ({
  page,
}) => {
  await page.goto("/");
  await expect(add(page)).toHaveCount(0);
  await prepare(page, "2 Smothering Tithe\n1 Palace Jailer\n3 Opt");
  await expect(page.getByText("2 jetons ajoutés à la liste.")).toBeVisible();
  await expect(tile(page, "Treasure")).toContainText("Créé par Smothering Tithe");
  await expect(tile(page, "Opt")).not.toContainText("Créé par");
  await expect(page.getByLabel("Liste de cartes")).toHaveValue(
    "2 Smothering Tithe\n1 Palace Jailer\n3 Opt\n\nTokens\n1 Treasure (TCMM) 48\n1 The Monarch (TMSC) 16",
  );
  await expect(tile(page, "Treasure")).toContainText("FR", { timeout: 15_000 });
  await expect(tile(page, "Treasure")).toContainText("Wizards");
  await expect(tile(page, "The Monarch")).toContainText("TMSC 16 · EN");
  await expect(page.getByRole("textbox", { name: "Quantité de Smothering Tithe" })).toHaveValue(
    "2",
  );
  await expect(page.getByText("8 cartes prêtes · 8 faces · 1 feuille A4")).toBeVisible();

  await expect(
    page.getByText("6 cartes au total · 2 en plusieurs exemplaires · 2 jetons"),
  ).toBeVisible();

  await add(page).click();
  await expect(page.getByText("Aucun jeton à ajouter.")).toBeVisible();
  await expect(tile(page, "Treasure")).toHaveCount(1);
  // La liste change : elle se prépare d'abord.
  await page.getByLabel("Liste de cartes").press("End");
  await page.getByLabel("Liste de cartes").pressSequentially("0");
  await expect(add(page)).toHaveCount(0);
});

test("Les trois donjons arrivent sans lien explicite et sans doublons", async ({ page }) => {
  await prepare(page, "2 Dungeon Descent");
  await expect(page.getByText("3 jetons ajoutés à la liste.")).toBeVisible();
  for (const name of dungeons)
    await expect(tile(page, name)).toContainText("Créé par Dungeon Descent");
  await add(page).click();
  await expect(page.getByText("Aucun jeton à ajouter.")).toBeVisible();
});
test("Jetons E7 : une panne se dit, et la liste ne change pas", async ({ page }) => {
  const state = await prepare(page, "2 Smothering Tithe", true);
  await expect(
    page.getByRole("alert").filter({ hasText: "La recherche des jetons a échoué." }),
  ).toBeVisible();
  await expect(page.getByLabel("Liste de cartes")).toHaveValue("2 Smothering Tithe");
  state.isDown = false;
  await add(page).click();
  await expect(page.getByText("1 jeton ajouté à la liste.")).toBeVisible();
});

test("85 : les cartes qui créent un jeton restent écrites après un rechargement", async ({
  page,
}) => {
  await prepare(page, "2 Smothering Tithe\n1 Palace Jailer");
  await add(page).click();
  await expect(tile(page, "The Monarch")).toContainText("Créé par Palace Jailer");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(tile(page, "The Monarch")).toContainText("Créé par Palace Jailer");
  // Une carte retirée du deck ne crée plus rien.
  await page.getByRole("button", { name: "Supprimer Palace Jailer" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(tile(page, "The Monarch")).not.toContainText("Créé par");
});
