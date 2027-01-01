import { expect, type Page, test } from "@playwright/test";

function rawCard(name: string, set = "cmm", number = "1") {
  return {
    id: `${name}-${set}-${number}`,
    name,
    set,
    collector_number: number,
    lang: "en",
    type_line: "Artifact",
    mana_cost: "{1}",
    image_status: "lowres",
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

/** Tout ce que le navigateur garde du site : le deck en cours, « Vault » et les réglages. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const { name = "" } = (await indexedDB.databases())[0] ?? {};
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const read = (store: string) =>
      new Promise<unknown[]>((resolve) => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result);
      });
    const result = {
      revisions: JSON.stringify(await read("revisions")),
      library: (await read("library")).length,
      print: localStorage.getItem("phyrexian-foundry:print"),
    };
    db.close();
    return result;
  });

test("reset : vide le Duplicator et sa mémoire, garde « Vault »", async ({ page }) => {
  const counter = { requests: 0 };
  await mockScryfall(page, counter);
  const reset = page.getByRole("button", { name: "Reset" });
  const prepare = page.getByRole("button", { name: "Préparer les visuels" });
  await page.goto("/");
  await list(page).fill("4 Sol Ring");
  await prepare.click();
  await expect(status(page)).toHaveText("4 cartes prêtes");

  // Un deck gardé dans « Vault » et un réglage d'impression.
  await page.getByRole("link", { name: "Vault" }).first().click();
  await page.getByRole("button", { name: "Enregistrer le deck" }).click();
  await page.getByLabel("Nom du deck").fill("Essai");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Deck enregistré.")).toBeVisible();
  await page.getByRole("link", { name: "Duplicator" }).first().click();
  await page.evaluate(() => localStorage.setItem("phyrexian-foundry:print", "{}"));

  // Annuler ne change rien.
  await reset.click();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(list(page)).toHaveValue("4 Sol Ring");

  await reset.click();
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(list(page)).toHaveValue("");
  await expect(reset).toBeFocused();
  await expect(page.getByRole("img", { name: "Sol Ring" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Créer le PDF" })).toHaveCount(0);
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await expect.poll(async () => (await stored(page)).revisions).not.toContain("Sol Ring");
  expect(await stored(page)).toMatchObject({ library: 1, print: null });

  // Rien ne revient, et la même carte se cherche de nouveau.
  await page.reload();
  await expect(list(page)).toHaveValue("");
  const before = counter.requests;
  await list(page).fill("1 Sol Ring");
  await prepare.click();
  await expect(status(page)).toHaveText("1 carte prête");
  expect(counter.requests).toBeGreaterThan(before);
});

test("reset : arrête une préparation en cours", async ({ page }) => {
  const counter = { requests: 0 };
  await mockScryfall(page, counter);
  await page.route("https://api.scryfall.com/cards/collection", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fallback();
  });
  await page.goto("/");
  await list(page).fill("4 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("progressbar")).toBeVisible();
  await page.getByRole("button", { name: "Reset" }).click();
  await page.getByRole("button", { name: "Confirmer" }).click();
  await page.waitForTimeout(1200);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Sol Ring" })).toHaveCount(0);
  await expect(list(page)).toHaveValue("");
});

test("un deck déjà enregistré retrouve ses filtres, ses images floues et ses coûts, sans changer", async ({
  page,
}) => {
  const counter = { requests: 0 };
  await mockScryfall(page, counter);
  await page.goto("/");
  await list(page).fill("4 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  const blurry = page.getByText("4 cartes ont une image floue.");
  const filter = page.getByRole("button", { name: "Artefacts 4" });
  await expect(filter).toBeVisible();
  await expect(blurry).toBeVisible();
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  // Le même deck, gardé aussi dans « Vault ».
  await page.getByRole("link", { name: "Vault" }).first().click();
  await page.getByRole("button", { name: "Enregistrer le deck" }).click();
  await page.getByLabel("Nom du deck").fill("Ancien");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Deck enregistré.")).toBeVisible();
  await page.getByRole("link", { name: "Duplicator" }).first().click();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open("phyrexian-foundry");
        request.onsuccess = () => {
          const transaction = request.result.transaction(["revisions", "library"], "readwrite");
          for (const name of ["revisions", "library"]) {
            const store = transaction.objectStore(name);
            const all = store.getAll();
            all.onsuccess = () => {
              for (const record of all.result) {
                for (const { card } of record.snapshot.entries) {
                  card.typeLine = undefined;
                  card.lowRes = undefined;
                  for (const face of card.faces) face.parts = undefined;
                }
                store.put(record);
              }
            };
          }
          transaction.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
  );
  // La page qui se ferme a fini de lire la carte, puis ses éditions : rien ne part plus d'elle.
  await expect.poll(() => counter.requests).toBe(2);
  counter.requests = 0;
  await page.reload();
  await expect(filter).toBeVisible();
  await expect(blurry).toBeVisible();
  await expect(quantityInput(page, "Sol Ring")).toHaveValue("4");
  expect(counter.requests).toBe(1);
  await expect(page.getByRole("img", { name: /générique/i }).first()).toBeVisible();
  // Tout est gardé : la fois d'après, plus rien à lire.
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(filter).toBeVisible();
  await expect(blurry).toBeVisible();
  expect(counter.requests).toBe(1);

  await page.getByRole("link", { name: "Vault" }).first().click();
  await page.getByRole("button", { name: "Ouvrir" }).click();
  await expect(filter).toBeVisible();
  await expect(blurry).toBeVisible();
  await expect(quantityInput(page, "Sol Ring")).toHaveValue("4");
  expect(counter.requests).toBe(2);
});

test("E1: une ligne ajoutée garde l'édition choisie et ne demande qu'une carte", async ({
  page,
}) => {
  const posts: Array<Array<{ name?: string; set?: string; collector_number?: string }>> = [];
  await page.route("https://api.scryfall.com/**", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ status: 404, json: {} });
    const { identifiers } = route.request().postDataJSON() as {
      identifiers: Array<{ name?: string; set?: string; collector_number?: string }>;
    };
    posts.push(identifiers);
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
  await page.goto("/");
  await list(page).fill("1 Sol Ring (cmm) 1");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(status(page)).toHaveText("1 carte prête");
  expect(posts).toHaveLength(1);

  posts.length = 0;
  await list(page).fill("1 Sol Ring (cmm) 1\n1 Island");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(status(page)).toHaveText("2 cartes prêtes");
  expect(posts).toHaveLength(1);
  expect(posts[0]).toEqual([{ name: "Island" }]);
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
});

test("E5: une panne pendant la recherche des nouvelles lignes garde les cartes gardées", async ({
  page,
}) => {
  let fail = false;
  await page.route("https://api.scryfall.com/**", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ status: 404, json: {} });
    if (fail) return route.fulfill({ status: 500, json: {} });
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
  await page.goto("/");
  await list(page).fill("1 Sol Ring (cmm) 1");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(status(page)).toHaveText("1 carte prête");
  fail = true;
  await list(page).fill("1 Sol Ring (cmm) 1\n1 Island (m11) 1");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Scryfall ne répond pas. La liste est conservée : réessaie dans un instant.",
  );
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
});
