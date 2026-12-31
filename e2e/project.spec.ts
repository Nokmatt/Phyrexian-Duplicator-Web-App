import { expect, type Page, test } from "@playwright/test";

function rawCard(name: string, set = "cmm", number = "1") {
  return {
    id: `${name}-${set}-${number}`,
    name,
    set,
    collector_number: number,
    lang: "en",
    image_uris: {
      normal: `https://cards.scryfall.io/normal/${encodeURIComponent(`${name}-${set}-${number}`)}.jpg`,
      png: `https://cards.scryfall.io/png/${encodeURIComponent(`${name}-${set}-${number}`)}.png`,
    },
  };
}

async function mockScryfall(page: Page, counter: { requests: number }) {
  await page.route("https://api.scryfall.com/**", async (route) => {
    counter.requests += 1;
    // La recherche des éditions, en arrière-plan, passe par une simple lecture.
    if (route.request().method() === "GET") return route.fulfill({ status: 404, json: {} });
    const { identifiers } = route.request().postDataJSON() as {
      identifiers: Array<{ name?: string; set?: string; collector_number?: string }>;
    };
    await route.fulfill({
      json: {
        data: identifiers.map((identifier) =>
          rawCard(
            identifier.name ?? "Sol Ring",
            identifier.set ?? "cmm",
            identifier.collector_number ?? "1",
          ),
        ),
        not_found: [],
      },
    });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
}

const list = (page: Page) => page.getByLabel("Liste de cartes");
const status = (page: Page) => page.getByRole("status").first();
const quantityInput = (page: Page, name: string) =>
  page.getByRole("textbox", { name: `Quantité de ${name}` });
const increase = (page: Page, name: string) =>
  page.getByRole("button", { name: `Augmenter la quantité de ${name}` });

test("projet : rechargement sans requête Scryfall, quantité et statut gardés", async ({ page }) => {
  const counter = { requests: 0 };
  await mockScryfall(page, counter);
  await page.goto("/");
  await list(page).fill("4 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await increase(page, "Sol Ring").click();
  await expect(status(page)).toHaveText("5 cartes prêtes");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();

  counter.requests = 0;
  await page.reload();
  await expect(list(page)).toHaveValue("4 Sol Ring");
  await expect(quantityInput(page, "Sol Ring")).toHaveValue("5");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  expect(counter.requests).toBe(0);
});

test("projet : deux onglets, le second est prévenu et peut recharger", async ({ context }) => {
  const first = await context.newPage();
  const second = await context.newPage();
  const counter = { requests: 0 };
  await mockScryfall(first, counter);
  await mockScryfall(second, counter);
  await first.goto("/");
  await list(first).fill("4 Sol Ring");
  await first.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(status(first)).toHaveText("4 cartes prêtes");
  await expect(first.getByText("Enregistré sur cet appareil")).toBeVisible();

  await second.goto("/");
  await expect(second.getByText("Enregistré sur cet appareil")).toBeVisible();

  await increase(first, "Sol Ring").click();
  await expect(first.getByText("Enregistré sur cet appareil")).toBeVisible();
  await expect(second.getByText("Le deck a changé dans un autre onglet.")).toBeVisible();
  // Le second onglet garde son état jusqu'au rechargement explicite.
  await expect(quantityInput(second, "Sol Ring")).toHaveValue("4");
  await second.getByRole("button", { name: "Recharger le deck enregistré" }).click();
  await expect(quantityInput(second, "Sol Ring")).toHaveValue("5");
});

test("projet : deux onglets ouverts à vide, le second n'écrase pas le premier", async ({
  context,
}) => {
  const first = await context.newPage();
  const second = await context.newPage();
  const errors: string[] = [];
  second.on("pageerror", (error) => errors.push(error.message));
  await first.goto("/");
  await second.goto("/");
  await expect(second.getByText("Non enregistré")).toBeVisible();
  await list(first).fill("4 Sol Ring");
  await expect(first.getByText("Enregistré sur cet appareil")).toBeVisible();
  await expect(second.getByText("Le deck a changé dans un autre onglet.")).toBeVisible();
  await list(second).fill("1 Island");
  await expect(second.getByText("Non enregistré")).toBeVisible();
  await first.reload();
  await expect(list(first)).toHaveValue("4 Sol Ring");
  expect(errors).toEqual([]);
});

test("projet : une donnée abîmée reste conservée après de nouvelles saisies", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("4 Sol Ring");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  const database = (broken: boolean) =>
    page.evaluate(
      (breakIt) =>
        new Promise<string[]>((resolve) => {
          const request = indexedDB.open("phyrexian-foundry");
          request.onsuccess = () => {
            const db = request.result;
            const transaction = db.transaction("revisions", "readwrite");
            const store = transaction.objectStore("revisions");
            const all = store.getAll();
            all.onsuccess = () => {
              if (!breakIt) return;
              for (const record of all.result) {
                store.put({ ...record, snapshot: { version: 99, text: "abîmé" } });
              }
            };
            transaction.oncomplete = () => {
              db.close();
              resolve(all.result.map((record) => String(record.snapshot.text)));
            };
          };
        }),
      broken,
    );
  await database(true);
  await page.reload();
  await expect(
    page.getByText("Les données enregistrées sont illisibles", { exact: false }),
  ).toBeVisible();
  for (const text of ["1 A", "1 B", "1 C"]) {
    await list(page).fill(text);
    await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  }
  expect(await database(false)).toContain("abîmé");
});

test("projet : le message d'enregistrement ne déplace pas la liste ni les résultats", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByText("Non enregistré")).toBeVisible();
  const before = {
    field: await list(page).boundingBox(),
    results: await status(page).boundingBox(),
  };
  await list(page).fill("4 Sol Ring");
  const saved = await page.getByText("Enregistré sur cet appareil").boundingBox();
  const field = await list(page).boundingBox();
  const results = await status(page).boundingBox();
  if (!saved || !field || !results) throw new Error("élément absent");
  // Le message à droite du titre, puis la barre, puis la liste : rien n'a bougé.
  expect(field).toEqual(before.field);
  expect(results).toEqual(before.results);
  expect(saved.y + saved.height).toBeLessThan(results.y);
  expect(results.y + results.height).toBeLessThan(field.y);
});
