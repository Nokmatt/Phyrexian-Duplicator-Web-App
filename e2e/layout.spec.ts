import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const theme = (page: Page) => page.locator("html").getAttribute("data-theme");

test("le mode sombre est le premier, et le mode clair est gardé après rechargement", async ({
  page,
}) => {
  await page.goto("/");
  expect(await theme(page)).toBe("dark");
  await page.getByRole("button", { name: "Passer en mode clair" }).click();
  await page.reload();
  expect(await theme(page)).toBe("light");
  await expect(page.getByRole("button", { name: "Passer en mode sombre" })).toBeVisible();
});

test("le site fonctionne quand le stockage est refusé", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get: () => {
        throw new DOMException("refusé", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Passer en mode clair" }).click();
  expect(await theme(page)).toBe("light");
});

test("la liste préparée reste après un aller-retour vers Incubator", async ({ page }) => {
  await page.route("https://api.scryfall.com/**", (route) =>
    route.fulfill({ json: { data: [], not_found: [{ name: "Sol Ring" }] }, status: 200 }),
  );
  await page.route("https://api.scryfall.com/cards/search**", (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.goto("/");
  await page.getByLabel("Liste de cartes").fill("4 Sol Ring");
  await page.getByRole("button", { name: "Préparer les visuels" }).click();
  await expect(page.getByText("Ligne 1 : Sol Ring")).toBeVisible();
  await page.getByRole("link", { name: "Incubator" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Incubator");
  await page.getByRole("link", { name: "Duplicator" }).click();
  await expect(page.getByText("Ligne 1 : Sol Ring")).toBeVisible();
  await expect(page.getByLabel("Liste de cartes")).toHaveValue("4 Sol Ring");
});

test("une adresse inconnue mène à l'accueil", async ({ page }) => {
  await page.goto("/inconnu");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page introuvable");
  await page.getByRole("link", { name: "Revenir à l'accueil" }).click();
  await expect(page.getByLabel("Liste de cartes")).toBeVisible();
});

test("l'onglet Augur ouvre une page d'attente avec son logo", async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: "Augur" });
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Augur");
  await expect(link).toHaveAttribute("aria-current", "page");
  const width = () => link.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth);
  await expect.poll(width).toBe(192);
});

for (const path of ["/", "/incubator", "/augur", "/inconnu"]) {
  for (const size of [
    { width: 320, height: 640 },
    { width: 1440, height: 1400 },
  ]) {
    test(`pied de page en bas sur ${path} à ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto(path);
      await expect(page.getByRole("contentinfo")).toHaveText(
        "Site de fans non officiel, sans lien avec Wizards of the Coast. Images issues de Scryfall, de Gatherer et du site de Wizards.",
      );
      const gap = await page.evaluate(() => {
        const footer = document.querySelector("footer")?.getBoundingClientRect().bottom ?? 0;
        const end = Math.max(document.documentElement.scrollHeight, window.innerHeight);
        return Math.abs(end - (footer + window.scrollY));
      });
      expect(gap).toBeLessThanOrEqual(1);
    });
  }
}

for (const width of [320, 1440]) {
  test(`navigation utilisable sans défilement horizontal à ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Incubator" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

for (const path of ["/", "/incubator", "/augur"]) {
  for (const mode of ["sombre", "clair"]) {
    test(`aucun défaut d'accessibilité détecté sur ${path} en mode ${mode}`, async ({ page }) => {
      await page.goto(path);
      if (mode === "clair") {
        await page.getByRole("button", { name: "Passer en mode clair" }).click();
      }
      // La couleur du bouton change en fondu : attendre la fin avant de mesurer le contraste.
      await page.evaluate(() => Promise.all(document.getAnimations().map((item) => item.finished)));
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  }
}

for (const [path, french, english] of [
  ["/", "Préparez, choisissez, imprimez.", "Prepare, select & print."],
  ["/incubator", "Personnalisez, créez, modifiez.", "Create, customize & transform."],
  ["/augur", "Analysez, améliorez, anticipez.", "Analyze, improve & anticipate."],
] as const) {
  test(`slogan de ${path} dans les deux langues`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByText(french)).toBeVisible();
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.getByText(english)).toBeVisible();
  });
}

for (const [path, french, english] of [
  ["/", "Duplicator · Phyrexian Foundry", "Duplicator · Phyrexian Foundry"],
  ["/library", "Vault · Phyrexian Foundry", "Vault · Phyrexian Foundry"],
  ["/incubator", "Incubator · Phyrexian Foundry", "Incubator · Phyrexian Foundry"],
  ["/augur", "Augur · Phyrexian Foundry", "Augur · Phyrexian Foundry"],
  ["/legal/cookies", "Cookies · Phyrexian Foundry", "Cookies · Phyrexian Foundry"],
  ["/library/", "Vault · Phyrexian Foundry", "Vault · Phyrexian Foundry"],
  ["/inconnu", "Page introuvable · Phyrexian Foundry", "Page not found · Phyrexian Foundry"],
] as const) {
  test(`titre de l'onglet de ${path} dans les deux langues`, async ({ page }) => {
    await page.goto(path);
    await expect.poll(() => page.title()).toBe(french);
    await page.getByRole("button", { name: "English" }).click();
    await expect.poll(() => page.title()).toBe(english);
  });
}

test("une page légale bloquée affiche l'erreur traduite avec en-tête, pied de page et Réessayer", async ({
  page,
}) => {
  await page.route("**/*LegalPage*", (route) => route.abort("failed"));
  await page.goto("/legal/cookies");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "La page n'a pas pu être chargée",
  );
  await expect(page.getByText("Vérifie ta connexion, puis réessaie.")).toBeVisible();
  await expect(page.getByText("Something went wrong!")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Outils" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  await page.unrouteAll({ behavior: "wait" });
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cookies et stockage local");
});

test("drapeau et interrupteur : compacts, avec une zone de clic de 44 px", async ({ page }) => {
  await page.goto("/");
  for (const name of ["English", "Passer en mode clair"]) {
    const box = await page.getByRole("button", { name }).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeLessThanOrEqual(64);
  }
});

const toggle = (page: Page) => page.getByRole("button", { name: "Replier la liste" });

test("Finitions E1+E2 : une icône devant le texte, le nom lu à voix haute ne change pas", async ({
  page,
}) => {
  await page.goto("/");
  const prepare = page.getByRole("button", { name: "Préparer les visuels", exact: true });
  await expect(prepare.locator("svg[aria-hidden=true]")).toHaveCount(1);
  expect((await toggle(page).boundingBox())?.width).toBeGreaterThan(100);
  await page.setViewportSize({ width: 390, height: 800 });
  const box = await toggle(page).boundingBox();
  expect(box?.width).toBeLessThanOrEqual(44);
  await page.setViewportSize({ width: 1440, height: 800 });

  await page.goto("/library");
  for (const name of ["Importer", "Enregistrer le deck"]) {
    const button = page.getByRole("button", { name });
    await expect(button.locator("svg[aria-hidden=true]")).toHaveCount(1);
  }
});

test("Finitions E4 : le logo Foundry au-dessus des liens du pied de page", async ({ page }) => {
  await page.goto("/");
  const links = page.getByRole("navigation", { name: "Informations légales" });
  const logo = links.locator("xpath=preceding-sibling::img");
  await expect(logo).toHaveAttribute("alt", "");
  const [image, nav] = [await logo.boundingBox(), await links.boundingBox()];
  expect(image?.height).toBe(20);
  expect((image?.y ?? 0) + 20).toBeLessThanOrEqual(nav?.y ?? 0);
});

test("Finitions E5 : 32 à 36 px à la souris, 44 px au doigt", async ({ page, browser }) => {
  const heights = async (tab: Page) => {
    const measured: number[] = [];
    for (const [path, names] of [
      ["/", ["Préparer les visuels", "Replier la liste"]],
      ["/library", ["Importer", "Enregistrer le deck"]],
    ] as const) {
      await tab.goto(path);
      for (const name of names)
        measured.push((await tab.getByRole("button", { name }).boundingBox())?.height ?? 0);
    }
    return measured;
  };
  for (const height of await heights(page)) {
    expect(height).toBeGreaterThanOrEqual(32);
    expect(height).toBeLessThanOrEqual(36);
  }
  const phone = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    hasTouch: true,
    isMobile: true,
    locale: "fr-FR",
    viewport: { width: 390, height: 800 },
  });
  // Firefox rend 43,99998 pour 44.
  for (const height of await heights(await phone.newPage()))
    expect(Math.round(height * 100) / 100).toBeGreaterThanOrEqual(44);
  await phone.close();
});
