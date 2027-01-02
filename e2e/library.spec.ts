import { expect, type Locator, type Page, test } from "@playwright/test";

const list = (page: Page) => page.getByLabel("Liste de cartes");
const nameInput = (page: Page) => page.getByLabel("Nom du deck");

const askToSave = (page: Page) => page.getByRole("button", { name: "Enregistrer le deck" }).click();
const submitName = (page: Page) =>
  page.getByRole("button", { name: "Enregistrer", exact: true }).click();
const deckCard = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true }).locator("..");
/** Une action du menu « … » d'un deck. */
async function act(page: Page, name: string, action: string) {
  const card = deckCard(page, name);
  await card.getByRole("button", { name: `Autres actions pour ${name}` }).click();
  await card.getByRole("button", { name: action, exact: true }).click();
}

async function saveCurrent(page: Page, name: string) {
  // Attendre l'enregistrement automatique avant de recharger la page.
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.goto("/library");
  await askToSave(page);
  await nameInput(page).fill(name);
  await submitName(page);
  await expect(page.getByRole("status").first()).toHaveText("Deck enregistré.");
}

test("bibliothèque : deux decks rouverts sans mélange", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("1 Sol Ring");
  await saveCurrent(page, "Premier");

  await page.goto("/");
  // Le deck enregistré revient d'abord : écrire pendant son retour mélangerait les deux textes.
  await expect(list(page)).toHaveValue("1 Sol Ring");
  await list(page).fill("2 Lightning Bolt");
  await saveCurrent(page, "Second");
  const stored = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("phyrexian-foundry", 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const all = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction("library", "readonly");
      const req = tx.objectStore("library").getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return all;
  });
  expect(stored).toHaveLength(2);

  await page
    .getByRole("heading", { name: "Premier" })
    .locator("..")
    .getByRole("button", { name: "Ouvrir" })
    .click();
  await expect(list(page)).toHaveValue("1 Sol Ring");

  await page.goto("/library");
  await page
    .getByRole("heading", { name: "Second" })
    .locator("..")
    .getByRole("button", { name: "Ouvrir" })
    .click();
  await expect(list(page)).toHaveValue("2 Lightning Bolt");
});

test("bibliothèque : le nom proposé vient du commandant", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("Commandant\n1 Atraxa, praetor's apprentice\n\n1 Sol Ring");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.goto("/library");
  await askToSave(page);
  await expect(nameInput(page)).toBeFocused();
  await expect(nameInput(page)).toHaveValue("Atraxa, praetor's apprentice");
});

test("bibliothèque : même nom demande confirmation, renommer et dupliquer", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("1 Sol Ring");
  await saveCurrent(page, "Doublon");
  await askToSave(page);
  await submitName(page);
  await expect(page.getByRole("alert")).toContainText("Un deck nommé « Doublon » existe déjà");
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Deck enregistré.");

  await act(page, "Doublon", "Dupliquer");
  await expect(page.getByRole("heading", { name: "Doublon (copie)" })).toBeVisible();

  await act(page, "Doublon", "Renommer");
  await page.getByLabel("Nouveau nom pour « Doublon »").fill("Renommé");
  await deckCard(page, "Doublon").locator("form").getByRole("button", { name: "Renommer" }).click();
  await expect(page.getByRole("heading", { name: "Renommé" })).toBeVisible();
});

test("bibliothèque : suppression avec confirmation", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("1 Sol Ring");
  await saveCurrent(page, "À supprimer");
  await act(page, "À supprimer", "Supprimer");
  await expect(page.getByRole("alert")).toContainText("Supprimer « À supprimer » ?");
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.getByRole("heading", { name: "À supprimer" })).toHaveCount(0);
});

test("bibliothèque : un deck illisible ne bloque pas les autres", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("1 Sol Ring");
  await saveCurrent(page, "Bonne");
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("phyrexian-foundry", 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("library", "readwrite");
      tx.objectStore("library").put({ id: "cassé", name: 42 });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Deck illisible" })).toBeVisible();
  await page
    .getByRole("heading", { name: "Bonne" })
    .locator("..")
    .getByRole("button", { name: "Ouvrir" })
    .click();
  await expect(list(page)).toHaveValue("1 Sol Ring");
});

test("bibliothèque : export puis import redonne le même deck", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("3 Sol Ring");
  await saveCurrent(page, "Aller-retour");
  const download = page.waitForEvent("download");
  await act(page, "Aller-retour", "Exporter");
  const file = await download;
  const path = await file.path();
  expect(path).toBeTruthy();
  if (!path) throw new Error("Aucun fichier téléchargé");
  await page.locator("input[type=file]").setInputFiles(path);
  await expect(page.getByRole("status").first()).toHaveText("Deck importé : Aller-retour (copie).");
  await page
    .getByRole("heading", { name: "Aller-retour (copie)" })
    .locator("..")
    .getByRole("button", { name: "Ouvrir" })
    .click();
  await expect(list(page)).toHaveValue("3 Sol Ring");
});

test("bibliothèque : import trop gros, version inconnue, abîmé", async ({ page, baseURL }) => {
  await page.goto("/library");
  const tooBig = Buffer.from("x".repeat(1_000_001));
  await page.locator("input[type=file]").setInputFiles({
    name: "gros.json",
    mimeType: "application/json",
    buffer: tooBig,
  });
  await expect(page.getByRole("status").first()).toHaveText(
    "Fichier trop gros : 1 000 000 caractères au maximum.",
  );
  await page.locator("input[type=file]").setInputFiles({
    name: "v99.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 99 })),
  });
  await expect(page.getByRole("status").first()).toHaveText(
    "Version de fichier inconnue. Rien n'a été importé.",
  );
  await page.locator("input[type=file]").setInputFiles({
    name: "abime.json",
    mimeType: "application/json",
    buffer: Buffer.from("{abîmé"),
  });
  await expect(page.getByRole("status").first()).toHaveText(
    "Fichier refusé : ce n'est pas un deck valide. Rien n'a été importé.",
  );
  expect(baseURL).toBeTruthy();
});

/** Scryfall simulé, qui compte ses requêtes. */
async function mockScryfall(page: Page) {
  const counter = { requests: 0 };
  await page.route("https://api.scryfall.com/**", async (route) => {
    counter.requests += 1;
    if (route.request().method() !== "POST") {
      await route.fulfill({ json: { data: [], has_more: false } });
      return;
    }
    const { identifiers } = route.request().postDataJSON() as { identifiers: { name: string }[] };
    await route.fulfill({
      json: {
        data: identifiers.map(({ name }) => ({
          id: name,
          name,
          set: "cmm",
          collector_number: "1",
          lang: "en",
          type_line: "Artifact",
          image_uris: {
            normal: `https://cards.scryfall.io/normal/${encodeURIComponent(name)}.jpg`,
            png: `https://cards.scryfall.io/png/${encodeURIComponent(name)}.png`,
          },
        })),
        not_found: [],
      },
    });
  });
  await page.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/card.jpg" }),
  );
  return counter;
}
const openLibrary = (page: Page) => page.getByRole("link", { name: "Vault" }).click();
async function saveHere(page: Page, name: string) {
  await openLibrary(page);
  await askToSave(page);
  await nameInput(page).fill(name);
  await submitName(page);
  await expect(page.getByRole("status").first()).toHaveText("Deck enregistré.");
}

test("bibliothèque : un deck rouvert garde cartes et quantités, sans requête, et reste le deck en cours", async ({
  page,
}) => {
  const counter = await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("4 Sol Ring\n1 Island");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await page.getByRole("button", { name: "Augmenter la quantité de Sol Ring" }).click();
  await page.getByRole("button", { name: "Diminuer la quantité de Island" }).click();
  await expect(page.getByRole("status").first()).toHaveText("5 cartes prêtes");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  // La pastille DPI se mesure après l'affichage : comparer une fois la mesure finie.
  await expect(page.locator("main")).not.toContainText("DPI …");
  // Cette phrase conclut la recherche des éditions, qui n'a pas lieu sur un deck rouvert.
  const noHelper =
    "Gatherer n'est pas disponible ici : seules les éditions de Scryfall sont proposées.";
  await expect(page.getByText(noHelper)).toBeVisible();
  const before = (await page.locator("main").textContent())?.replace(noHelper, "");
  await saveHere(page, "Préparé");

  await page.getByRole("link", { name: "Duplicator" }).click();
  await list(page).fill("9 Plains");
  await saveHere(page, "Autre");
  counter.requests = 0;
  await deckCard(page, "Préparé").getByRole("button", { name: "Ouvrir" }).click();
  await expect(page.getByRole("status").first()).toHaveText("5 cartes prêtes");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await expect.poll(() => page.locator("main").textContent()).toBe(before);

  await page.reload();
  await expect(page.getByRole("status").first()).toHaveText("5 cartes prêtes");
  await expect(list(page)).toHaveValue("4 Sol Ring\n1 Island");
  expect(counter.requests).toBe(0);
});

test("bibliothèque : ouvrir demande avant de remplacer un deck non gardé", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("1 Sol Ring");
  await saveHere(page, "Gardé");
  await page.getByRole("link", { name: "Duplicator" }).click();
  await list(page).fill("2 Pas gardé");
  await openLibrary(page);
  const open = deckCard(page, "Gardé").getByRole("button", { name: "Ouvrir" });
  await open.click();
  await expect(page.getByRole("alert")).toContainText("Le remplacer ?");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(open).toBeFocused();
  await page.getByRole("link", { name: "Duplicator" }).click();
  await expect(list(page)).toHaveValue("2 Pas gardé");

  await openLibrary(page);
  await open.click();
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(list(page)).toHaveValue("1 Sol Ring");
});

test("bibliothèque : un fichier avec une image étrangère est refusé, sans requête", async ({
  page,
}) => {
  const foreign: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("exemple.invalid")) foreign.push(request.url());
  });
  await page.goto("/library");
  await expect(page.getByText("Aucun deck enregistré pour l'instant.")).toBeVisible();
  for (const url of ["https://exemple.invalid/a.png", "javascript:alert(1)"]) {
    const savedAt = "2026-12-30T10:00:00.000Z";
    const face = { name: "Sol Ring", previewUrl: url, originalUrl: url };
    const card = { id: "1", name: "Sol Ring", set: "c21", number: "1", lang: "fr", faces: [face] };
    const line = { line: 1, quantity: 1, name: "Sol Ring", section: "main" };
    const entries = [{ line, card, fallback: false }];
    const snapshot = {
      version: 1,
      savedAt,
      text: "1 Sol Ring",
      status: "ready",
      entries,
      problems: [],
    };
    await page.locator("input[type=file]").setInputFiles({
      name: "piege.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ version: 1, name: "Piège", savedAt, snapshot })),
    });
    await expect(page.getByRole("status").first()).toContainText("Fichier refusé");
  }
  await expect(page.getByText("Aucun deck enregistré pour l'instant.")).toBeVisible();
  expect(foreign).toEqual([]);
});

test("bibliothèque : base ancienne ouverte ailleurs, message puis deck conservé", async ({
  context,
}) => {
  const old = await context.newPage();
  await old.route("**/ancienne", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>ancien onglet</p>" }),
  );
  await old.goto("/ancienne");
  // La base du ticket 16 : version 1, sans bibliothèque, avec un deck en cours.
  await old.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("phyrexian-foundry", 1);
        request.onerror = () => reject(request.error);
        request.onupgradeneeded = () => {
          const savedAt = "2026-12-30T10:00:00.000Z";
          const snapshot = { version: 1, revision: 1, savedAt, text: "4 Sol Ring" };
          request.result.createObjectStore("revisions", { keyPath: "id" }).put({
            id: "current:1",
            projectId: "current",
            revision: 1,
            snapshot: { ...snapshot, status: "idle", entries: [], problems: [] },
          });
          request.result
            .createObjectStore("projects", { keyPath: "projectId" })
            .put({ projectId: "current", revision: 1, updatedAt: savedAt });
        };
        request.onsuccess = () => resolve();
      }),
  );
  const page = await context.newPage();
  await page.goto("/");
  const blocked = page.getByText("Ferme les autres onglets de Phyrexian Foundry, puis recharge.");
  await expect(blocked).toBeVisible();
  await old.close();
  // Une saisie avant le rechargement n'écrase pas le deck déjà enregistré.
  await list(page).fill("1 Island");
  await expect(blocked).toBeVisible();
  await page.reload();
  await expect(list(page)).toHaveValue("4 Sol Ring");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
});

test("bibliothèque : cet onglet laisse la place à une version plus récente", async ({ page }) => {
  await page.goto("/library");
  await expect(page.getByText("Aucun deck enregistré pour l'instant.")).toBeVisible();
  const version = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open("phyrexian-foundry", 3);
        request.onblocked = () => reject(new Error("bloquée"));
        request.onsuccess = () => resolve(request.result.version);
      }),
  );
  expect(version).toBe(3);
});

test("bibliothèque : un échec d'écriture s'affiche et ne change rien", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("1 Sol Ring");
  await saveHere(page, "Fragile");
  await page.evaluate(() => {
    const fail = () => {
      throw new DOMException("plein", "QuotaExceededError");
    };
    IDBObjectStore.prototype.put = fail;
    IDBObjectStore.prototype.delete = fail;
  });
  const status = page.getByRole("status").first();
  const plein = "Il n'y a plus de place sur cet appareil. Rien n'a été enregistré.";
  await act(page, "Fragile", "Dupliquer");
  await expect(status).toHaveText(plein);
  await act(page, "Fragile", "Supprimer");
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(status).toHaveText(plein);
  await expect(page.getByRole("heading", { name: "Fragile" })).toBeVisible();
});

for (const width of [320, 1280]) {
  test(`bibliothèque : rien ne déborde à ${width} px, même avec un nom long`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await list(page).fill("1 Sol Ring");
    await saveHere(page, "W".repeat(80));
    await act(page, "W".repeat(80), "Supprimer");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test("bibliothèque : menu et formulaire au clavier, Échap rend le focus", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("4 Sol Ring\n1 Island\n\nSideboard\n3 Plains");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("status").first()).toHaveText("5 cartes prêtes");
  await saveHere(page, "Clavier");
  const card = deckCard(page, "Clavier");
  // Comme dans Duplicator : la réserve n'est pas comptée si elle ne s'imprime pas.
  await expect(card.getByText("5 cartes · 5 faces")).toBeVisible();
  await expect(card.locator('img[src^="https://cards.scryfall.io/"]')).toHaveCount(2);

  const more = card.getByRole("button", { name: "Autres actions pour Clavier" });
  const rename = card.getByRole("button", { name: "Renommer" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(rename).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(rename).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(rename).toBeHidden();
  await expect(more).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const field = page.getByLabel("Nouveau nom pour « Clavier »");
  await expect(field).toBeFocused();
  await expect(page.locator('button[data-variant="primary"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(more).toBeFocused();
});

test("Vault E1+E2+E3 : chercher et trier à partir de six decks", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("1 Sol Ring");
  await saveCurrent(page, "Éléments");
  const search = page.getByRole("searchbox", { name: "Chercher un deck par son nom" });
  await expect(search).toHaveCount(0);
  for (const name of ["Zombies", "Dragons", "Elfes", "Anges", "Gobelins"]) {
    await askToSave(page);
    await nameInput(page).fill(name);
    await submitName(page);
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  const names = page.getByRole("listitem").getByRole("heading", { level: 3 });
  await expect(names.first()).toHaveText("Gobelins");
  await page.getByLabel("Trier les decks").selectOption("Nom");
  await expect(names).toHaveText(["Anges", "Dragons", "Éléments", "Elfes", "Gobelins", "Zombies"]);

  await search.fill("ELE");
  await expect(names).toHaveText(["Éléments"]);
  await expect(page.getByText("1 sur 6 decks")).toBeVisible();
  await search.fill("sorciers");
  await expect(page.getByText("Aucun deck ne porte ce nom.")).toBeVisible();
  await page.getByRole("button", { name: "Effacer la recherche" }).click();
  await expect(names).toHaveCount(6);

  await search.fill("dragons");
  await act(page, "Dragons", "Dupliquer");
  await expect(search).toHaveValue("");
  await expect(names).toHaveCount(7);
});

const commander = (page: Page) => page.getByRole("button", { name: /^Commandant (?!:)/ });
const covers = (page: Page, name: string) => deckCard(page, name).locator("img");
async function choose(page: Page, typed: string, name: string) {
  await commander(page).click();
  await page.getByRole("combobox", { name: "Chercher une carte du deck" }).fill(typed);
  await expect(page.getByRole("listbox").getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(commander(page)).toHaveText(name);
}

test("113 E2+E3+E5 : le commandant choisi donne son nom au PDF et au deck", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("1 Sol Ring\n1 Krenko, Mob Boss\n25 Mountain");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(commander(page)).toHaveText("Choisir dans la liste");
  await choose(page, "boss", "Krenko, Mob Boss");
  await expect(list(page)).toHaveValue("1 Sol Ring\n//commander 1 Krenko, Mob Boss\n25 Mountain");
  await expect(page.getByRole("heading", { name: "Commandant", exact: true })).toBeVisible();
  // Rien à préparer de nouveau : les cartes sont déjà là.
  await expect(page.getByRole("status").first()).toHaveText("27 cartes prêtes");
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  expect((await waiting).suggestedFilename().replaceAll("_", " ")).toBe("Krenko, Mob Boss.pdf");

  await openLibrary(page);
  await askToSave(page);
  await expect(nameInput(page)).toHaveValue("Krenko, Mob Boss");
  await choose(page, "sol", "Sol Ring");
  await expect(nameInput(page)).toHaveValue("Sol Ring");
  // Un nom écrit par la personne reste.
  await nameInput(page).fill("Mon deck");
  await choose(page, "krenko", "Krenko, Mob Boss");
  await expect(nameInput(page)).toHaveValue("Mon deck");
});

test("113 E4+E6 : dans Vault, le commandant choisi passe devant", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("1 Sol Ring\n1 Skullclamp\n1 Forest\n1 Krenko");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("status").first()).toHaveText("4 cartes prêtes");
  await saveHere(page, "Gobelins");
  await expect(covers(page, "Gobelins").first()).toHaveAttribute("src", /Sol%20Ring/);
  await act(page, "Gobelins", "Commandant");
  await commander(page).click();
  await page.getByRole("option", { name: "Krenko" }).click();
  await expect(page.getByRole("status").first()).toHaveText("Commandant enregistré.");
  await expect(covers(page, "Gobelins").first()).toHaveAttribute("src", /Krenko/);
  await expect(covers(page, "Gobelins").first()).toHaveCSS("z-index", "1");

  // Le deck encore ouvert dans Duplicator suit : l'ouvrir ne demande rien.
  await deckCard(page, "Gobelins").getByRole("button", { name: "Ouvrir" }).click();
  await expect(list(page)).toHaveValue("1 Sol Ring\n1 Skullclamp\n1 Forest\n//commander 1 Krenko");
  await commander(page).click();
  await page.getByRole("option", { name: "Aucun" }).click();
  await expect(list(page)).toHaveValue("1 Sol Ring\n1 Skullclamp\n1 Forest\n1 Krenko");
});

test("113 E1+E4 : une liste pas encore préparée a aussi son commandant", async ({ page }) => {
  await page.goto("/");
  await list(page).fill("//commander\n1 Krenko\n1 Sol Ring\n1 Skullclamp\n25 Mountain");
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await openLibrary(page);
  await askToSave(page);
  await expect(nameInput(page)).toHaveValue("Krenko");
  await choose(page, "skull", "Skullclamp");
  await expect(nameInput(page)).toHaveValue("Skullclamp");
});

test("121 E1+E2 : la liste et le commandant restent à leur place", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("1 Sol Ring\n1 Krenko, Mob Boss");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  const top = async (each: Locator) => (await each.boundingBox())?.y ?? Number.NaN;
  const left = async (each: Locator) => (await each.boundingBox())?.x ?? Number.NaN;
  const toggle = page.getByRole("button", { name: "Replier la liste" });
  const link = page.getByLabel("Lien d'un deck");
  const filters = page.getByRole("button", { name: /^Artefacts/ });
  await expect(commander(page)).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByLabel("Personnalisé", { exact: true }).check();
    const reset = page.getByRole("button", { name: "Reprendre les valeurs par défaut" });
    await expect(reset).toBeVisible();
    expect(await top(toggle)).toBeGreaterThan(await top(reset));
    expect((await top(link)) - (await top(toggle))).toBeGreaterThan(0);
    expect((await top(link)) - (await top(toggle))).toBeLessThan(120);
    expect(await left(toggle)).toBe(await left(link));
    expect((await top(filters)) - (await top(commander(page)))).toBeGreaterThan(0);
    expect((await top(filters)) - (await top(commander(page)))).toBeLessThan(120);
  }
});

test("122 E1+E2+E3 : le deck s'enregistre depuis Duplicator, et garde son nom", async ({
  page,
}) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("//commander 1 Krenko, Mob Boss\n1 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  const keep = page.getByRole("button", { name: "Enregistrer le deck" });
  await keep.click();
  await expect(nameInput(page)).toHaveValue("Krenko, Mob Boss");
  await expect(page.locator("[data-variant=primary]")).toHaveCount(1);
  await nameInput(page).fill("Gobelins");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Deck enregistré.")).toBeVisible();

  // Le deck change, puis s'enregistre sous le même nom.
  await keep.click();
  await list(page).fill("//commander 1 Krenko, Mob Boss\n1 Sol Ring\n1 Forest");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByRole("status").first()).toHaveText("3 cartes prêtes");
  await keep.click();
  await expect(nameInput(page)).toHaveValue("Gobelins");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText(/« Gobelins » existe déjà/)).toBeVisible();
  await page.getByRole("button", { name: "Confirmer" }).click();
  await page.getByRole("main").getByRole("link", { name: "Vault" }).click();
  await expect(page.getByRole("heading", { name: "Gobelins" })).toBeVisible();
  await expect(deckCard(page, "Gobelins")).toContainText("3 cartes");
});
