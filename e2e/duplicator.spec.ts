import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const MISSING = "Carte Absente";
const DELVER = "Delver of Secrets // Insectile Aberration";
const images = (id: string) => ({
  normal: `https://cards.scryfall.io/normal/${encodeURIComponent(id)}.jpg`,
  png: `https://cards.scryfall.io/png/${encodeURIComponent(id)}.png`,
});

function rawCard(name: string, set = "cmm", number = "1") {
  const typeLine =
    name === "Sol Ring"
      ? "Artifact"
      : name === "Island" || name === "Forest"
        ? "Land"
        : name === "Delver of Secrets"
          ? "Creature — Human"
          : undefined;
  const base = {
    id: `${name}-${set}-${number}`,
    name,
    set,
    collector_number: number,
    lang: "en",
    ...(typeLine ? { type_line: typeLine } : {}),
  };
  if (name !== "Delver of Secrets")
    return { ...base, image_uris: images(`${name}-${set}-${number}`) };
  const faces = DELVER.split(" // ").map((face, index) => ({
    name: face,
    type_line: index === 0 ? "Creature — Human" : "Creature — Insect",
    image_uris: images(face),
  }));
  return { ...base, name: DELVER, card_faces: faces };
}

/** Simule Scryfall. Les réglages rendus peuvent changer pendant le test. */
async function mockScryfall(page: Page, { status = 200, delay = 0 } = {}) {
  const network = { status, delay, imageRequests: 0 };
  await page.route("https://api.scryfall.com/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, network.delay));
    if (network.status !== 200) return route.fulfill({ status: network.status, json: {} });
    if (route.request().url().includes("/search")) {
      const q = new URL(route.request().url()).searchParams.get("q") ?? "";
      const token = q.includes("is:token") && /!"([^"]+)"/.exec(q)?.[1];
      const data = token ? [rawCard(token)] : q.includes("Sol Ring") ? [rawCard("Sol Ring")] : [];
      return route.fulfill({ status: 200, json: { data } });
    }
    const { identifiers } = route.request().postDataJSON() as {
      identifiers: Array<{ name?: string; set?: string; collector_number?: string }>;
    };
    const data = identifiers.flatMap((identifier) => {
      if (identifier.set && identifier.collector_number) {
        if (identifier.set === "zzz") return [];
        return [
          rawCard(identifier.name ?? "Sol Ring", identifier.set, identifier.collector_number),
        ];
      }
      if (!identifier.name || identifier.name === MISSING) return [];
      return [rawCard(identifier.name)];
    });
    return route.fulfill({ json: { data, not_found: [] } });
  });
  await page.route("https://cards.scryfall.io/**", (route) => {
    network.imageRequests += 1;
    return route.fulfill({ path: "tests/fixtures/card.jpg" });
  });
  return network;
}

const list = (page: Page) => page.getByLabel("Liste de cartes");
const linkField = (page: Page) => page.getByLabel("Lien d'un deck");
const readLink = (page: Page) => page.getByRole("button", { name: "Lire le lien" });
const button = (page: Page) => page.getByRole("button", { name: "Préparer les visuels" });
const status = (page: Page) => page.getByRole("status");

async function prepare(page: Page, text: string) {
  await page.goto("/");
  await list(page).fill(text);
  await button(page).click();
}

test("plan 1, normal : l'image, le nom et la quantité s'affichent", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
  await expect(page.getByRole("listitem")).toContainText("Sol Ring");
  await expect(page.getByRole("textbox", { name: "Quantité de Sol Ring" })).toHaveValue("4");
});

test("une carte à deux faces montre ses deux images", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `1 ${DELVER}`);
  await expect(status(page)).toHaveText("1 carte prête");
  await expect(page.getByRole("img", { name: "Delver of Secrets" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Insectile Aberration" })).toBeVisible();
});

for (const width of [320, 390, 768, 1440]) {
  test(`plan 2, limite : pas de défilement horizontal à ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockScryfall(page);
    await prepare(page, `4 Sol Ring\n1 ${DELVER}\n1 ${MISSING}\n0 Island\n12 Forest`);
    await expect(status(page)).toHaveText("17 cartes prêtes");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test("plan 3, erreur : la liste reste et un nouvel essai réussit", async ({ page }) => {
  const network = await mockScryfall(page, { status: 503 });
  await prepare(page, "4 Sol Ring");
  await expect(page.getByRole("alert")).toContainText("Scryfall ne répond pas");
  await expect(list(page)).toHaveValue("4 Sol Ring");

  network.status = 200;
  await button(page).click();
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("plan 4, partiel : cartes absentes et lignes non comprises sont signalées", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, `1 Sol Ring\n2 ${MISSING}\n501 Island`);
  await expect(status(page)).toHaveText("1 carte prête");
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
  await expect(page.getByText(`Ligne 2 : ${MISSING}`)).toBeVisible();
  await expect(page.getByText("Ligne 3 : 501 Island (quantité entre 0 et 500)")).toBeVisible();
});

test("la recherche des cartes montre une barre qui avance, puis la retire", async ({ page }) => {
  await mockScryfall(page, { delay: 700 });
  await page.goto("/");
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await list(page).fill(Array.from({ length: 100 }, (_, index) => `1 Card ${index}`).join("\n"));
  // Chaque valeur affichée est notée dans la page : aucune ne peut passer entre deux lectures.
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const value = document.querySelector<HTMLProgressElement>(
        'progress[aria-label="Recherche des cartes…"]',
      )?.value;
      if (value !== undefined && value !== seen.at(-1)) seen.push(value);
    }).observe(document.body, { attributes: true, childList: true, subtree: true });
  });
  await button(page).click();
  const bar = page.getByRole("progressbar", { name: "Recherche des cartes…" });
  await expect(bar).toBeVisible();
  await expect(
    page.getByText(/^Recherche chez Scryfall · cartes 1 à 75 sur 100 · Card 0, /),
  ).toBeVisible();
  await expect(bar.locator("+ span")).toHaveText(/^\d+ % · 1 s$/);
  await expect(status(page)).toHaveText("100 cartes prêtes", { timeout: 30_000 });
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(seen.length).toBeGreaterThanOrEqual(3);
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  await expect(bar).toHaveCount(0);
});

test("plan 5, volume : attente visible en moins de 200 ms, images différées", async ({ page }) => {
  const network = await mockScryfall(page, { delay: 300 });
  await page.goto("/");
  await list(page).fill(Array.from({ length: 100 }, (_, index) => `1 Card ${index}`).join("\n"));
  const delay = await button(page).evaluate(
    (element) =>
      new Promise<number>((resolve) => {
        const message = document.querySelector('[role="status"]');
        const start = performance.now();
        const check = () => {
          if (message?.textContent?.includes("Recherche")) resolve(performance.now() - start);
          else requestAnimationFrame(check);
        };
        (element as HTMLButtonElement).click();
        requestAnimationFrame(check);
      }),
  );
  console.log(`Message d'attente affiché en ${delay.toFixed(0)} ms`);
  expect(delay).toBeLessThan(200);

  await expect(status(page)).toHaveText("100 cartes prêtes");
  // Les recherches continuent en fond : seul le compte des images doit se poser.
  let asked = 0;
  await expect
    .poll(
      () => {
        const last = asked;
        asked = network.imageRequests;
        return asked > 0 && asked === last;
      },
      { intervals: [500] },
    )
    .toBe(true);
  console.log(`Images demandées sans défiler : ${network.imageRequests} sur 100`);
  expect(network.imageRequests).toBeLessThan(100);
});

test("plan 6, accessibilité : aucun défaut détecté sur l'écran rempli", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `4 Sol Ring\n1 ${MISSING}\n0 Island`);
  await expect(status(page)).toHaveText("4 cartes prêtes");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("tout se fait au clavier, avec un focus visible", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await expect(list(page)).toBeVisible();
  // Le premier arrêt est le lien « Aller au contenu », qui passe l'en-tête.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  // Le lien vient d'abord ; son bouton, éteint tant qu'il est vide, se passe.
  await expect(linkField(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(list(page)).toBeFocused();
  // Le champ s'ouvre à l'écriture une fois le deck gardé relu.
  await expect(list(page)).toBeEditable();
  await page.keyboard.type("2 Sol Ring");
  await page.keyboard.press("Tab");
  await expect(button(page)).toBeFocused();
  await expect(button(page)).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(status(page)).toHaveText("2 cartes prêtes");
});

test("une liste sans carte affiche une aide, sans appel au réseau", async ({ page }) => {
  await mockScryfall(page, { status: 503 });
  await prepare(page, "");
  await expect(status(page)).toContainText("Aucune carte à préparer");
});

test("E2 : deux éditions de Sol Ring donnent deux images différentes", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring (CMM) 396\n1 Sol Ring (2XM) 1");
  await expect(status(page)).toHaveText("2 cartes prêtes");
  const imgs = page.getByRole("img", { name: "Sol Ring" });
  await expect(imgs).toHaveCount(2);
  const srcs = await imgs.evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLImageElement).src),
  );
  expect(new Set(srcs).size).toBe(2);
});

test("E4 : édition inconnue, la carte est trouvée par son nom et l'écran le dit", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "1 Sol Ring (ZZZ) 999");
  await expect(status(page)).toHaveText("1 carte prête");
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Édition demandée introuvable" })).toBeVisible();
  await expect(page.getByRole("listitem").first()).toContainText("carte trouvée par son nom");
});

const FULL = "Deck\n1 Sol Ring\n\nSideboard\n2 Negate\n\nMaybeboard\n3 Opt\n\nTokens\n4 Treasure";
const also = (page: Page, group: string) =>
  page.getByRole("checkbox", { name: `Imprimer aussi : ${group}` });

test("E5: réserve, maybeboard et jetons suivent leur case, dans le compteur et le PDF", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, FULL);
  // Au départ : le deck et les jetons écrits, sans la réserve ni le maybeboard.
  await expect(status(page)).toHaveText("5 cartes prêtes");
  await expect(also(page, "Jetons")).toBeChecked();
  await expect(also(page, "Réserve")).not.toBeChecked();
  await expect(also(page, "Maybeboard")).not.toBeChecked();
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await expect(page.getByText("5 cartes prêtes · 5 faces · 1 feuille A4")).toBeVisible();

  await also(page, "Réserve").check();
  await also(page, "Maybeboard").check();
  await expect(status(page)).toHaveText("10 cartes prêtes");
  await expect(page.getByText("10 cartes prêtes · 10 faces · 2 feuilles A4")).toBeVisible();
  await also(page, "Jetons").uncheck();
  await expect(status(page)).toHaveText("6 cartes prêtes");
});

test("E5: une carte introuvable d'un groupe non coché n'est pas comptée pour le PDF", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, `1 Sol Ring\n\nSideboard\n2 ${MISSING}`);
  await expect(status(page)).toHaveText("1 carte prête");
  await expect(page.getByText(`Ligne 4 : ${MISSING}`)).toBeVisible();
  await expect(page.getByText("ne seront pas dans le PDF", { exact: false })).toHaveCount(0);
});

test("E5: une réserve seule explique quoi cocher", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "Sideboard\n2 Negate");
  await expect(status(page)).toContainText("coche « Imprimer aussi »");
  await also(page, "Réserve").check();
  await expect(status(page)).toHaveText("2 cartes prêtes");
});

test("A6: les cases suivent le deck : rechargement, « Vault », copie, export et import", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, FULL);
  await also(page, "Réserve").check();
  await also(page, "Jetons").uncheck();
  const kept = async () => {
    await expect(status(page)).toHaveText("3 cartes prêtes");
    await expect(also(page, "Réserve")).toBeChecked();
    await expect(also(page, "Maybeboard")).not.toBeChecked();
    await expect(also(page, "Jetons")).not.toBeChecked();
  };
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await kept();

  const library = page.getByRole("link", { name: "Vault" });
  await library.click();
  await page.getByRole("button", { name: "Enregistrer le deck" }).click();
  await page.getByLabel("Nom du deck").fill("Cases");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(status(page)).toHaveText("Deck enregistré.");
  // Une case changée compte comme un changement : ouvrir demande d'abord.
  await page.getByRole("link", { name: "Duplicator" }).click();
  await also(page, "Maybeboard").check();
  await library.click();
  const card = (name: string) => page.getByRole("heading", { name, exact: true }).locator("..");
  const act = async (action: string) => {
    await card("Cases").getByRole("button", { name: "Autres actions pour Cases" }).click();
    await card("Cases").getByRole("button", { name: action }).click();
  };
  await card("Cases").getByRole("button", { name: "Ouvrir" }).click();
  await page.getByRole("button", { name: "Confirmer" }).click();
  await kept();

  await library.click();
  await act("Dupliquer");
  await card("Cases (copie)").getByRole("button", { name: "Ouvrir" }).click();
  await kept();

  await library.click();
  const download = page.waitForEvent("download");
  await act("Exporter");
  await page.locator("input[type=file]").setInputFiles(await (await download).path());
  await card("Cases (copie 2)").getByRole("button", { name: "Ouvrir" }).click();
  await kept();
});

test("E5: les cases à 320 px, sans débordement ni défaut axe", async ({ page }) => {
  await mockScryfall(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await prepare(page, FULL);
  await expect(also(page, "Maybeboard")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("la liste se replie sans rien perdre, et reste repliée d'une page à l'autre", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  const image = page.getByRole("img", { name: "Sol Ring" });
  const open = (await image.boundingBox())?.x ?? 0;
  await page.getByRole("button", { name: "Replier la liste" }).click();
  const toggle = page.getByRole("button", { name: "Liste de cartes" });
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#deck-list")).toBeHidden();
  expect((await image.boundingBox())?.x ?? 0).toBeLessThan(open);
  await page.getByRole("link", { name: "Incubator" }).click();
  await page.getByRole("link", { name: "Duplicator" }).click();
  await expect(page.locator("#deck-list")).toBeHidden();
  await toggle.click();
  await expect(page.locator("#deck-list")).toHaveValue("4 Sol Ring");
});

test("un seul bouton rouge : préparer si la liste a changé, sinon créer le PDF", async ({
  page,
}) => {
  await mockScryfall(page);
  const red = page.locator('button[data-variant="primary"]');
  const create = page.getByRole("button", { name: "Créer le PDF" });
  await prepare(page, "4 Sol Ring");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(red).toHaveText(["Créer le PDF"]);
  await list(page).fill("4 Sol Ring\n1 Island");
  await expect(red).toHaveText(["Préparer les visuels"]);
  await expect(create).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("Liste modifiée : prépare de nouveau les visuels.")).toBeVisible();
  // Un deck rouvert le dit aussi : les cartes enregistrées ne suivent pas la liste.
  await expect(page.getByText("Enregistré sur cet appareil")).toBeVisible();
  await page.reload();
  await expect(red).toHaveText(["Préparer les visuels"]);
  await list(page).fill("4 Sol Ring");
  await button(page).click();
  await expect(red).toHaveText(["Créer le PDF"]);
  await page.reload();
  await expect(red).toHaveText(["Créer le PDF"]);
});

test("E1 : un bouton par type présent, avec le compteur de quantités", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `4 Sol Ring\n1 ${DELVER}\n2 Island\n1 Forest`);
  await expect(page.getByRole("button", { name: "Créatures 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Artefacts 4" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Terrains 3" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Éphémères 0" })).toHaveCount(0);
});

test("tous les jetons sont sous le filtre Tokens, quel que soit leur type", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `4 Sol Ring\n\nTokens\n2 ${DELVER}\n3 Treasure`);
  await expect(page.getByRole("button", { name: "Créatures" })).toHaveCount(0);
  await page.getByRole("button", { name: "Tokens 5" }).click();
  await expect(page.getByRole("img", { name: "Treasure" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Sol Ring" })).toHaveCount(0);
});

test("E2 : les filtres se cumulent et aucun actif montre tout", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, `4 Sol Ring\n1 ${DELVER}\n2 Island`);
  await page.getByRole("button", { name: "Créatures 1" }).click();
  await expect(page.getByRole("img", { name: "Delver of Secrets" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Sol Ring" })).toHaveCount(0);
  await page.getByRole("button", { name: "Artefacts 4" }).click();
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Créatures 1" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Créatures 1" }).click();
  await page.getByRole("button", { name: "Artefacts 4" }).click();
  await expect(page.getByRole("img", { name: "Island" })).toBeVisible();
});

test("E3 : le retrait des filtres apparaît en premier dès qu'un filtre est actif", async ({
  page,
}) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring\n2 Island");
  await expect(page.getByRole("button", { name: "Retirer les filtres de type" })).toHaveCount(0);
  await page.getByRole("button", { name: "Terrains 2" }).click();
  const clear = page.getByRole("button", { name: "Retirer les filtres de type" });
  await expect(clear).toBeVisible();
  await expect(clear).toHaveAttribute("title", "Retirer les filtres de type");
  await clear.click();
  await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
});

test("E9 : le nombre de cartes visibles est annoncé", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring\n2 Island");
  await expect(page.getByText("visibles")).toHaveCount(0);
  await page.getByRole("button", { name: "Terrains 2" }).click();
  await expect(page.getByText("2 cartes visibles")).toBeVisible();
  await page.getByRole("button", { name: "Artefacts 4" }).click();
  await expect(page.getByText("6 cartes visibles")).toBeVisible();
});

test("E7 : un type actif passé à 0 garde son bouton", async ({ page }) => {
  await mockScryfall(page);
  await prepare(page, "4 Sol Ring\n2 Island");
  await page.getByRole("button", { name: "Terrains 2" }).click();
  await page.getByRole("textbox", { name: "Quantité de Island" }).fill("0");
  await page.getByRole("textbox", { name: "Quantité de Island" }).press("Enter");
  await expect(page.getByRole("button", { name: "Terrains 0" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Terrains 0" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("39 E1 : ouvrir un .txt remplace la liste et propose de reprendre l'ancienne", async ({
  page,
}) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("1 Island");
  await page.locator('input[type="file"]').setInputFiles({
    name: "deck.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("4 Sol Ring\n2 Island"),
  });
  await expect(list(page)).toHaveValue("4 Sol Ring\n2 Island");
  await page.getByRole("button", { name: "Reprendre l'ancienne liste" }).click();
  await expect(list(page)).toHaveValue("1 Island");
});

test("39 E1 : un CSV Quantity,Card Name devient une liste", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "deck.csv",
    mimeType: "text/csv",
    buffer: Buffer.from('Quantity,Card Name\n4,"Sol Ring"\n1,Island'),
  });
  await expect(list(page)).toHaveValue("4 Sol Ring\n1 Island");
  await expect(page.getByRole("button", { name: "Reprendre l'ancienne liste" })).toHaveCount(0);
});

test("39 E2 : déposer un fichier sur le champ le charge", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await page.locator("#deck-list").waitFor();
  await page.evaluate(() => {
    const field = document.querySelector("#deck-list") as HTMLTextAreaElement;
    const transfer = new DataTransfer();
    transfer.items.add(new File(["2 Island"], "deck.dec", { type: "text/plain" }));
    field.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true }));
  });
  await expect(list(page)).toHaveValue("2 Island");
});

test("39 E3 : la reprise disparaît à la prochaine préparation", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("1 Island");
  await page.locator('input[type="file"]').setInputFiles({
    name: "deck.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("4 Sol Ring"),
  });
  await expect(page.getByRole("button", { name: "Reprendre l'ancienne liste" })).toBeVisible();
  await button(page).click();
  await expect(page.getByRole("button", { name: "Reprendre l'ancienne liste" })).toHaveCount(0);
});

test("39 E4 : un fichier vide ou non-texte ne change pas la liste", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("1 Island");
  await page.locator('input[type="file"]').setInputFiles({
    name: "vide.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(""),
  });
  await expect(page.getByRole("alert")).toHaveText(
    "Le fichier est vide : la liste n'a pas changé.",
  );
  await expect(list(page)).toHaveValue("1 Island");
  await page.locator('input[type="file"]').setInputFiles({
    name: "image.txt",
    mimeType: "text/plain",
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
  });
  await expect(page.getByRole("alert")).toContainText("n'est pas un texte de liste");
  await expect(list(page)).toHaveValue("1 Island");
});

test("39 E3 : la reprise se fait au clavier", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("1 Island");
  await page.locator('input[type="file"]').setInputFiles({
    name: "deck.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("4 Sol Ring"),
  });
  const restore = page.getByRole("button", { name: "Reprendre l'ancienne liste" });
  await restore.focus();
  await page.keyboard.press("Enter");
  await expect(list(page)).toHaveValue("1 Island");
});

test("39 : un Reset oublie aussi l'ancienne liste", async ({ page }) => {
  await mockScryfall(page);
  await page.goto("/");
  await list(page).fill("1 Island");
  await page.locator('input[type="file"]').setInputFiles({
    name: "deck.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("4 Sol Ring"),
  });
  await expect(list(page)).toHaveValue("4 Sol Ring");
  await page.getByRole("button", { name: "Reset" }).click();
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(list(page)).toHaveValue("");
  await expect(page.getByRole("button", { name: "Reprendre l'ancienne liste" })).toHaveCount(0);
});

test("40 E1+E3 : un lien EDHREC remplit la liste, puis prépare les cartes", async ({ page }) => {
  await mockScryfall(page);
  await page.route("https://json.edhrec.com/**", (route) =>
    route.fulfill({
      json: { deck: { commander: ["Atraxa"], cards: { Artifact: [["Sol Ring", 2]] } } },
    }),
  );
  await prepare(page, "https://edhrec.com/average-decks/atraxa");
  await expect(list(page)).toHaveValue("Commander\n1 Atraxa\n\nDeck\n2 Sol Ring");
  await expect(status(page)).toHaveText("3 cartes prêtes");
});

test("111 : le lien a son champ, l'ancienne liste se reprend, un lien inconnu se dit", async ({
  page,
}) => {
  await mockScryfall(page);
  const asked: string[] = [];
  await page.route("https://json.edhrec.com/**", (route) => {
    asked.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      json: { deck: { commander: ["Atraxa"], cards: { Artifact: [["Sol Ring", 2]] } } },
    });
  });
  await prepare(page, "4 Sol Ring");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(readLink(page)).toBeDisabled();
  for (const [link, message] of [
    ["https://exemple.fr/deck", "Ce lien n'est pas celui d'un deck"],
    ["https://edhrec.com/deckpreview/abc", "EDHREC ne laisse pas lire ce deck précis"],
  ] as const) {
    await linkField(page).fill(link);
    await readLink(page).click();
    await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
  }
  await linkField(page).fill("https://edhrec.com/commanders/atraxa");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await linkField(page).press("Enter");
  await expect(list(page)).toHaveValue("Commander\n1 Atraxa\n\nDeck\n2 Sol Ring");
  await expect(status(page)).toHaveText("3 cartes prêtes");
  expect(asked).toEqual(["/pages/average-decks/atraxa.json"]);
  await page.getByRole("button", { name: "Reprendre l'ancienne liste" }).click();
  await expect(list(page)).toHaveValue("4 Sol Ring");
});

test("40 E4+E5+E7 : un lien non lu reste dans le champ, et les cartes prêtes aussi", async ({
  page,
  context,
}) => {
  await mockScryfall(page);
  await context.route("https://moxfield.com/**", (route) => route.fulfill({ body: "Moxfield" }));
  await page.route("**/aide/etat", (route) => route.fulfill({ status: 404 }));
  await prepare(page, "4 Sol Ring");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  for (const [link, message] of [
    [
      "https://archidekt.com/decks/42",
      "Le serveur qui lit les liens Archidekt n'est pas joignable",
    ],
    ["https://moxfield.com/decks/abcDEF_123", "Dans son onglet, ouvre « More », puis « Export »"],
  ] as const) {
    await linkField(page).fill(link);
    await readLink(page).click();
    await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
    await expect(linkField(page)).toHaveValue(link);
    await expect(list(page)).toHaveValue("4 Sol Ring");
    await expect(page.getByRole("img", { name: "Sol Ring" })).toBeVisible();
  }
});

test("111 E6 : un lien refusé n'arrête pas les cartes qui se préparent", async ({ page }) => {
  await mockScryfall(page);
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("https://api.scryfall.com/cards/**", async (route) => {
    await held;
    await route.fallback();
  });
  await page.route("https://json.edhrec.com/**", (route) => route.fulfill({ status: 403 }));
  await prepare(page, "4 Sol Ring");
  await linkField(page).fill("https://edhrec.com/commanders/atraxa");
  await readLink(page).click();
  await expect(page.getByRole("alert")).toContainText("EDHREC ne trouve pas ce deck");
  answer();
  await expect(status(page)).toHaveText("4 cartes prêtes");
});

test("52 : après un refus de Moxfield, la liste copiée se colle et se prépare d'un geste", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Seul Chromium laisse un essai écrire dans le presse-papiers.",
  );
  await mockScryfall(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/aide/etat", (route) => route.fulfill({ json: { app: "aide", version: 1 } }));
  await page.route("**/aide/deck/moxfield", (route) => route.fulfill({ json: { lecture: true } }));
  await page.route("**/aide/deck/moxfield/abcDEF_123", (route) =>
    route.fulfill({ status: 403, json: { erreur: "refus" } }),
  );
  await page.goto("/");
  await linkField(page).fill("https://moxfield.com/decks/abcDEF_123");
  await readLink(page).click();
  await expect(page.getByRole("link", { name: "Ouvrir le deck sur Moxfield" })).toHaveAttribute(
    "href",
    "https://moxfield.com/decks/abcDEF_123",
  );
  const paste = page.getByRole("button", { name: "Coller la liste" });
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await paste.click();
  await expect(list(page)).toBeFocused();

  await page.evaluate(() => navigator.clipboard.writeText("4 Sol Ring"));
  await paste.click();
  await expect(list(page)).toHaveValue("4 Sol Ring");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(paste).toHaveCount(0);
});

test("112 : un lien Moxfield s'ouvre dans un onglet, et la liste copiée se pose au retour", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Seul Chromium laisse un essai écrire dans le presse-papiers.",
  );
  await mockScryfall(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await context.route("https://moxfield.com/**", (route) => route.fulfill({ body: "Moxfield" }));
  await page.route("**/aide/deck/moxfield", (route) => route.fulfill({ json: { lecture: false } }));
  await prepare(page, "1 Island");
  await linkField(page).fill("https://moxfield.com/decks/abcDEF_123");
  const opened = context.waitForEvent("page");
  await readLink(page).click();
  const tab = await opened;
  expect(tab.url()).toBe("https://moxfield.com/decks/abcDEF_123");
  await tab.close();

  const comeBack = async (copied: string) => {
    await page.evaluate((text) => navigator.clipboard.writeText(text), copied);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  };
  await comeBack("Bonjour,\nà demain");
  await expect(page.getByText("Pas de nouvelle liste à coller.")).toBeVisible();
  await expect(list(page)).toHaveValue("1 Island");

  await comeBack("1 Sol Ring\n3 Island");
  await expect(page.getByText("Deck list copiée 4 cartes")).toBeVisible();
  await expect(list(page)).toHaveValue("1 Sol Ring\n3 Island");
  await expect(status(page)).toHaveText("4 cartes prêtes");
  await expect(page.getByRole("button", { name: "Coller la liste" })).toHaveCount(0);

  // Une fois posée, plus rien ne lit le presse-papiers.
  await comeBack("7 Sol Ring");
  await expect(list(page)).toHaveValue("1 Sol Ring\n3 Island");
  await page.getByRole("button", { name: "Reprendre l'ancienne liste" }).click();
  await expect(list(page)).toHaveValue("1 Island");
});

test("112 E4 : sans accès au presse-papiers, l'écran demande un clic", async ({
  page,
  context,
}) => {
  await mockScryfall(page);
  await context.route("https://moxfield.com/**", (route) => route.fulfill({ body: "Moxfield" }));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { readText: () => Promise.reject(new Error("refus")) },
    });
  });
  await page.goto("/");
  await linkField(page).fill("https://moxfield.com/decks/abcDEF_123");
  await readLink(page).click();
  await expect(page.getByRole("button", { name: "Coller la liste" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("Ton navigateur attend un clic")).toBeVisible();
  await page.getByRole("button", { name: "Coller la liste" }).click();
  await expect(list(page)).toBeFocused();
});
