import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { chooseArt, openFinish, openTexts } from "./editor.ts";

const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const slider = (page: Page, name: string) => page.getByRole("slider", { name });
const canvas = (page: Page) => page.getByRole("img", { name: /^Aperçu/ });
/** La couleur d'un point de la carte, en unités de la scène. */
const pixel = (page: Page, x: number, y: number) =>
  canvas(page).evaluate(
    (each, [left, top]) =>
      [
        ...((each as HTMLCanvasElement)
          .getContext("2d")
          ?.getImageData((left ?? 0) / 2, (top ?? 0) / 2, 1, 1).data ?? []),
      ]
        .slice(0, 3)
        .join(),
    [x, y],
  );

async function start(page: Page) {
  await page.route(/scryfall\.(com|io)|\/aide\//, (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.goto("/incubator");
  await field(page, "Nom").fill("Essai");
}

test("60 E1+E2 : un texte se pose, se colore en HEX ou RVB, s'annule et revient", async ({
  page,
}) => {
  await start(page);
  await button(page, "Ajouter un texte").click();
  await field(page, "Texte du calque").fill("█");
  await slider(page, "Taille").fill("400");
  await field(page, "HEX").fill("#00ff00");
  await expect(field(page, "Vert")).toHaveValue("255");
  await expect.poll(() => pixel(page, 750, 690)).toBe("0,255,0");
  await field(page, "Rouge").fill("255");
  await expect(field(page, "HEX")).toHaveValue("#ffff00");
  await expect.poll(() => pixel(page, 750, 690)).toBe("255,255,0");

  await button(page, "Masquer █").click();
  await expect.poll(() => pixel(page, 750, 690)).not.toBe("255,255,0");
  await button(page, "Annuler").click();
  await expect.poll(() => pixel(page, 750, 690)).toBe("255,255,0");

  await page.waitForTimeout(600);
  await page.reload();
  await expect.poll(() => pixel(page, 750, 690)).toBe("255,255,0");
});

test("60 E3 : une image se pose, passe devant ou derrière, et se déplace à la souris", async ({
  page,
}) => {
  // Firefox refuse un geste qui sort de la fenêtre.
  await page.setViewportSize({ width: 1280, height: 1600 });
  await start(page);
  const red = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#f00"/></svg>`;
  const png = await page.evaluate(async (svg) => {
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await image.decode();
    const sheet = document.createElement("canvas");
    sheet.width = 200;
    sheet.height = 200;
    sheet.getContext("2d")?.drawImage(image, 0, 0);
    return sheet.toDataURL("image/png").split(",")[1] ?? "";
  }, red);
  await page.locator('input[type=file][aria-label="Poser une image"]').setInputFiles({
    name: "carre.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  const isRed = async (x: number, y: number) => {
    const [r = 0, g = 0, b = 0] = (await pixel(page, x, y)).split(",").map(Number);
    return r > 230 && g < 30 && b < 30;
  };
  await expect.poll(() => isRed(750, 690)).toBe(true);

  // 68 : en cercle, le coin du carré disparaît et le centre reste.
  await expect.poll(() => isRed(480, 420)).toBe(true);
  await page.getByText("En cercle").click();
  await expect.poll(() => isRed(480, 420)).toBe(false);
  expect(await isRed(750, 690)).toBe(true);
  await page.getByText("Coins ronds").click();
  await expect.poll(() => isRed(480, 420)).toBe(true);
  expect(await isRed(454, 394)).toBe(false);

  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("aperçu absent");
  const at = (x: number, y: number) =>
    [box.x + (x / 1500) * box.width, box.y + (y / 2100) * box.height] as const;
  await page.mouse.move(...at(750, 690));
  await page.mouse.down();
  await page.mouse.move(...at(750, 1400), { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => isRed(750, 1400)).toBe(true);
  expect(await isRed(750, 690)).toBe(false);

  // Verrouillé, il ne bouge plus et ne se retire plus.
  await button(page, "Verrouiller carre").click();
  await expect(button(page, "Retirer")).toBeDisabled();
  await page.mouse.move(...at(750, 1400));
  await page.mouse.down();
  await page.mouse.move(...at(750, 800), { steps: 4 });
  await page.mouse.up();
  expect(await isRed(750, 1400)).toBe(true);
  await button(page, "Verrouiller carre").click();

  await button(page, "Ajouter un texte").click();
  await field(page, "Texte du calque").fill("█");
  await slider(page, "Position verticale").fill("1400");
  await expect.poll(() => isRed(750, 1400)).toBe(false);
  await button(page, "Vers l'arrière").click();
  await expect.poll(() => isRed(750, 1400)).toBe(true);
});

for (const width of [320, 1280])
  test(`60 E4 : les calques tiennent à ${width} px, sans défaut d'accessibilité`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 800 });
    await start(page);
    await button(page, "Ajouter un texte").click();
    await field(page, "Texte du calque").fill("Un texte bien plus long que la place offerte ici");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

test("61 E3 : le cadre prend la couleur choisie, et la couronne se pose au-dessus du nom", async ({
  page,
}) => {
  await start(page);
  const before = await pixel(page, 750, 60);
  await openFinish(page);
  await page.getByText("Couronne de légende").click();
  await expect.poll(() => pixel(page, 750, 60)).not.toBe(before);
  await page.getByText("Ma couleur").click();
  await field(page, "HEX").fill("#00c800");
  await expect
    .poll(async () => {
      const [red = 0, green = 0, blue = 0] = (await pixel(page, 75, 1000)).split(",").map(Number);
      return green > red * 1.5 && green > blue * 1.5;
    })
    .toBe(true);
  await page.waitForTimeout(600);
  await page.reload();
  await openFinish(page);
  await expect(field(page, "HEX")).toHaveValue("#00c800");
  await expect(page.getByRole("checkbox", { name: "Couronne de légende" })).toBeChecked();
});

test("65 E1+E2 : une carte prend la présentation d'une autre, et l'annulation la rend", async ({
  page,
}) => {
  await start(page);
  await expect(page.getByRole("combobox", { name: "Présentation d'une autre" })).toHaveCount(0);
  await page.getByText("Grande illustration").click();
  await openFinish(page);
  await page.getByText("Ma couleur", { exact: true }).click();
  await field(page, "HEX").fill("#00ff00");
  await button(page, "Ajouter un texte").click();
  await field(page, "Texte du calque").fill("Série");
  await button(page, "Garder sans l'ajouter").click();
  await expect(page.getByText("Essai est dans tes cartes.")).toBeVisible();

  await openTexts(page);
  await field(page, "Nom").fill("Seconde");
  await openFinish(page);
  await page
    .getByRole("combobox", { name: "Présentation d'une autre" })
    .selectOption({ label: "Essai" });
  await expect(field(page, "Nom")).toHaveValue("Seconde");
  await expect(page.getByRole("radio", { name: "Grande illustration" })).toBeChecked();
  await expect(field(page, "HEX")).toHaveValue("#00ff00");
  await expect(button(page, "Masquer Série")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await button(page, "Annuler").click();
  await expect(page.getByRole("radio", { name: "Avec cadre" })).toBeChecked();
  await expect(button(page, "Masquer Série")).toHaveCount(0);
  await expect(field(page, "Nom")).toHaveValue("Seconde");
});

test("66 E1+E2 : le cadre se partage en deux, selon le coût ou au choix", async ({ page }) => {
  await start(page);
  // Le filet de couleur, à gauche et à droite de l'illustration.
  const sides = async () => [await pixel(page, 106, 700), await pixel(page, 1394, 700)];
  await expect.poll(async () => new Set(await sides()).size).toBe(1);
  await field(page, "Coût de mana").fill("2BR");
  await expect.poll(async () => new Set(await sides()).size).toBe(2);
  await openFinish(page);
  await page.getByText("Multicolore", { exact: true }).click();
  await expect.poll(async () => new Set(await sides()).size).toBe(1);

  await page.getByText("Ma couleur", { exact: true }).click();
  await page.getByText("Deux couleurs", { exact: true }).click();
  await page
    .getByRole("group", { name: "Couleur de droite" })
    .getByRole("textbox", { name: "HEX" })
    .fill("#00ff00");
  await expect
    .poll(async () => (await pixel(page, 1394, 700)).split(",").map(Number)[1])
    .toBeGreaterThan(150);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await button(page, "Annuler").click();
  await button(page, "Annuler").click();
  await expect(page.getByRole("group", { name: "Couleur de droite" })).toHaveCount(0);
});

test("78 E1 : la rareté colore le symbole, et se retrouve après un rechargement", async ({
  page,
}) => {
  await start(page);
  const symbol = () => pixel(page, 1322, 1237);
  await expect.poll(symbol).toBe("22,17,15");
  await openFinish(page);
  await page.getByText("Mythique", { exact: true }).click();
  await expect.poll(async () => Number((await symbol()).split(",")[0])).toBeGreaterThan(180);
  await page.waitForTimeout(600);
  await page.reload();
  await openFinish(page);
  await expect(page.getByRole("radio", { name: "Mythique" })).toBeChecked();
});

test("67 E1 : une image collée ou déposée devient l'illustration, un texte collé reste au champ", async ({
  page,
}) => {
  await start(page);
  /** Colle ou dépose une image unie, comme le ferait le système. */
  const give = (kind: "paste" | "drop", color: string, text?: string) =>
    field(page, "Nom").evaluate(
      async (target, [kind, color, text]) => {
        const canvas = new OffscreenCanvas(300, 300);
        const context = canvas.getContext("2d");
        if (!context) return;
        context.fillStyle = color ?? "";
        context.fillRect(0, 0, 300, 300);
        const data = new DataTransfer();
        data.items.add(new File([await canvas.convertToBlob()], "a.png", { type: "image/png" }));
        if (text) data.setData("text/plain", text);
        const options = { bubbles: true, cancelable: true };
        const paste = new ClipboardEvent("paste", options);
        // Firefox vide le contenu donné à la construction.
        Object.defineProperty(paste, "clipboardData", { value: data });
        target.dispatchEvent(
          kind === "paste" ? paste : new DragEvent("drop", { ...options, dataTransfer: data }),
        );
      },
      [kind, color, text] as const,
    );
  await give("paste", "#00ff00");
  await expect.poll(() => pixel(page, 750, 690)).toBe("0,255,0");
  await give("drop", "#0000ff");
  await expect.poll(() => pixel(page, 750, 690)).toBe("0,0,255");
  await give("paste", "#ff0000", "Un nom");
  await page.waitForTimeout(300);
  expect(await pixel(page, 750, 690)).toBe("0,0,255");
});

test("89 : la valeur d'un curseur s'écrit à la main, et compte pour une action", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await start(page);
  await button(page, "Ajouter un texte").click();
  const angle = slider(page, "Angle");
  const typed = field(page, "Angle °");
  await typed.fill("-45");
  await expect(angle).toHaveValue("-45");
  // Au-delà du curseur, la valeur écrite passe ; démesurée, elle s'arrête à une borne de sécurité.
  await typed.fill("400");
  await typed.press("Enter");
  await expect(angle).toHaveValue("180");
  await expect(typed).toHaveValue("400");
  await typed.press("ArrowDown");
  await expect(typed).toHaveValue("399");
  await typed.fill("abc");
  await typed.blur();
  await expect(typed).toHaveValue("399");
  await typed.fill("99999");
  await typed.press("Enter");
  await expect(typed).toHaveValue("3600");
  await field(page, "Position horizontale %").fill("12,5");
  await field(page, "Position horizontale %").blur();
  await expect(slider(page, "Position horizontale")).toHaveValue(/^18[5-9]|190$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.screenshot({ path: "test-results/valeurs-320.png", fullPage: true });
});

/** Un point de la carte à l'écran, en unités de la scène. */
async function screen(page: Page) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("aperçu absent");
  return (x: number, y: number) =>
    [box.x + (x / 1500) * box.width, box.y + (y / 2100) * box.height] as const;
}
const row = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("90 E1 : un clic choisit un élément de la carte, un glissement le déplace, « Annuler » le rend", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  await start(page);
  await expect(page.getByText("Clique sur une partie de la carte")).toBeVisible();
  const at = await screen(page);
  const mark = page.getByTestId("mark");
  // La carte se choisit une fois dessinée : un clic donné avant ne trouve rien.
  await expect(async () => {
    await page.mouse.click(...at(180, 156));
    await expect(row(page, "Nom")).toHaveAttribute("aria-pressed", "true", { timeout: 300 });
  }).toPass({ timeout: 5000 });
  const before = await mark.boundingBox();

  await page.mouse.move(...at(180, 156));
  await page.mouse.down();
  await page.mouse.move(...at(180, 856), { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => ((await mark.boundingBox())?.y ?? 0) - (before?.y ?? 0))
    .toBeGreaterThan(100);
  await button(page, "Annuler").click();
  await expect.poll(async () => (await mark.boundingBox())?.y).toBeCloseTo(before?.y ?? 0, 0);

  // À côté du nom, c'est son bandeau ; un double clic sur le nom mène à son champ.
  await page.mouse.click(...at(900, 156));
  await expect(row(page, "Contour du nom")).toHaveAttribute("aria-pressed", "true");
  await page.mouse.dblclick(...at(180, 156));
  await expect(field(page, "Nom")).toBeFocused();
});

test("106 : une pastille colore un élément d'un clic, et sa couleur d'origine revient", async ({
  page,
}) => {
  await start(page);
  const border = () => pixel(page, 750, 20);
  const before = await border();
  await row(page, "Bord").click();
  await button(page, "Rouge").click();
  await expect.poll(border).toBe("211,32,42");
  await expect(button(page, "Rouge")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Couleur d'origine").click();
  await expect.poll(border).toBe(before);

  // L'illustration et le coût aussi : toute partie a ses couleurs.
  const art = () => pixel(page, 750, 500);
  const plain = await art();
  await row(page, "Illustration").click();
  await button(page, "Vert").click();
  await expect.poll(art).not.toBe(plain);
});

test("105 + 108 : une illustration étendue touche les côtés, une bataille se dessine couchée", async ({
  page,
}) => {
  await start(page);
  const side = () => pixel(page, 20, 800);
  const before = await side();
  await page.getByRole("radio", { name: "Art étendu" }).check();
  await expect.poll(side).not.toBe(before);
  await page.getByRole("radio", { name: "Bataille couchée" }).check();
  await expect.poll(side).toBe(before);
  await field(page, "Nom").fill("Invasion");
  const box = (await page.locator("canvas").first().boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  };
  // Le nom se lit de bas en haut, le long du bord gauche.
  await page.mouse.click(box.x + (130 / 1500) * box.width, box.y + (1750 / 2100) * box.height);
  await expect(row(page, "Nom")).toHaveAttribute("aria-pressed", "true");
});

test("110 : la flèche de double face vient avec le verso, se choisit et se masque", async ({
  page,
}) => {
  await start(page);
  await field(page, "Nom").fill("Veilleur");
  const ring = () => pixel(page, 150, 205);
  const plain = await ring();
  await expect(row(page, "Flèche de double face")).toHaveCount(0);
  await button(page, "Ajouter un verso").click();
  await page.getByText("Recto", { exact: true }).click();
  await expect(row(page, "Flèche de double face")).toBeVisible();
  await expect.poll(ring).not.toBe(plain);
  await button(page, "Masquer Flèche de double face").click();
  await expect.poll(ring).toBe(plain);
  await button(page, "Masquer Flèche de double face").click();

  await page
    .getByRole("combobox", { name: "Carte double face" })
    .selectOption("Deux faces au choix, recto");
  const tag = () => pixel(page, 400, 1900);
  const empty = await tag();
  await field(page, "Rappel de l'autre face").fill("Terrain {T} : Ajoutez {G}.");
  await expect.poll(tag).not.toBe(empty);
  await field(page, "Pastille de couleur").fill("RG");
  await expect(row(page, "Pastille de couleur")).toBeVisible();

  // Retirer le verso retire aussi sa flèche, en un seul geste.
  await button(page, "Retirer le verso").click();
  await expect(row(page, "Flèche de double face")).toHaveCount(0);
  await button(page, "Annuler").click();
  await expect(row(page, "Flèche de double face")).toBeVisible();
});

test("90 E2 : chaque élément change de couleur, se masque, se retire et revient", async ({
  page,
}) => {
  await start(page);
  await row(page, "Bord").click();
  await page.getByText("Couleur personnalisée").click();
  await field(page, "HEX").fill("#00ff00");
  await expect.poll(() => pixel(page, 750, 20)).toBe("0,255,0");
  await button(page, "Masquer Bord").click();
  await expect.poll(() => pixel(page, 750, 20)).toBe("0,0,0");
  await button(page, "Masquer Bord").click();

  const inText = () => pixel(page, 750, 1880);
  await expect.poll(inText).not.toBe("0,0,0");
  await row(page, "Fond du texte").click();
  await button(page, "Retirer").click();
  await expect(row(page, "Fond du texte")).toHaveCount(0);
  await page.getByText("Ajouter une partie de carte").click();
  await button(page, "Ajouter : Fond du texte").click();
  await expect(row(page, "Fond du texte")).toHaveAttribute("aria-pressed", "true");

  // La pastille vient avec une rare, et se pose aussi sur une commune.
  const middle = () => pixel(page, 715, 1940);
  const plain = await middle();
  await button(page, "Ajouter : Pastille brillante").click();
  await expect.poll(middle).not.toBe(plain);
  await page.waitForTimeout(600);
  await page.reload();
  await expect(row(page, "Pastille brillante")).toBeVisible();
  await expect.poll(() => pixel(page, 750, 20)).toBe("0,255,0");
});

test("90 E3 : un calque se range à la souris dans la liste, aussi haute que la carte", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  await start(page);
  const list = page.getByRole("group", { name: "Calques" });
  const [cardBox, listBox] = [await canvas(page).boundingBox(), await list.boundingBox()];
  expect(Math.abs((cardBox?.height ?? 0) - (listBox?.height ?? 1))).toBeLessThan(3);
  expect(cardBox?.x).toBeLessThan(listBox?.x ?? 0);
  const fieldBox = await field(page, "Nom").boundingBox();
  expect(fieldBox?.x).toBeLessThan(cardBox?.x ?? 0);

  await button(page, "Ajouter un texte").click();
  await field(page, "Texte du calque").fill("█");
  await slider(page, "Taille").fill("400");
  const [r, g, b] = [255, 255, 255];
  await expect.poll(() => pixel(page, 750, 690)).toBe(`${r},${g},${b}`);
  const names = () => list.locator("li").evaluateAll((all) => all.map((each) => each.textContent));
  await row(page, "█").hover();
  await page.mouse.down();
  const target = await row(page, "Illustration").boundingBox();
  if (!target) throw new Error("ligne absente");
  await page.mouse.move(target.x + 40, target.y + target.height - 3, { steps: 6 });
  await page.mouse.up();
  await expect.poll(names).toContain("█");
  const order = await names();
  expect(order.indexOf("█")).toBe(order.indexOf("Illustration") + 1);
  await expect.poll(() => pixel(page, 750, 690)).not.toBe("255,255,255");
});

/** La transparence d'un point de la carte. */
const alpha = (page: Page, x: number, y: number) =>
  canvas(page).evaluate(
    (each, [left, top]) =>
      (each as HTMLCanvasElement)
        .getContext("2d")
        ?.getImageData((left ?? 0) / 2, (top ?? 0) / 2, 1, 1).data[3],
    [x, y],
  );
const masks = (page: Page) => page.locator('li[data-id] button[aria-label^="Masquer"]');

test("116 : la couleur choisie est exacte, le bord n'est qu'un tour, et sans calque il ne reste rien", async ({
  page,
}) => {
  await start(page);
  await openTexts(page);
  await field(page, "Force et endurance").fill("2/2");
  await row(page, "Contour de la force").click();
  await button(page, "Rouge").click();
  // Le rouge de la pastille, et non un rouge éclairci.
  await expect.poll(() => pixel(page, 1215, 1940)).toBe("211,32,42");

  for (const each of await masks(page).all())
    if ((await each.getAttribute("aria-label")) !== "Masquer Bord") await each.click();
  await expect.poll(() => alpha(page, 750, 1000)).toBe(0);
  expect(await alpha(page, 20, 1000)).toBe(255);
  await button(page, "Masquer Bord").click();
  await expect.poll(() => alpha(page, 20, 1000)).toBe(0);
});

test("117 : tout calque se supprime, toute partie s'ajoute, même deux fois, avec son propre texte", async ({
  page,
}) => {
  await start(page);
  await button(page, "Supprimer Illustration").click();
  await expect(row(page, "Illustration")).toHaveCount(0);
  await page.getByText("Ajouter une partie de carte").click();
  await button(page, "Ajouter : Illustration").click();
  await expect(row(page, "Illustration")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Ajouter : Nom").click();
  await expect(row(page, "Nom 2")).toHaveAttribute("aria-pressed", "true");
  await field(page, "Texte de ce calque").fill("Le double");
  await button(page, "Ajouter : Force et endurance").click();
  await expect(row(page, "Force et endurance")).toHaveAttribute("aria-pressed", "true");

  await page.waitForTimeout(600);
  await page.reload();
  await row(page, "Nom 2").click();
  await expect(field(page, "Texte de ce calque")).toHaveValue("Le double");
  await row(page, "Nom 2").press("Delete");
  await expect(row(page, "Nom 2")).toHaveCount(0);

  // Masquer garde la mention sur le rendu. La corbeille la supprime aussi du rendu.
  const removeNotice = button(page, "Supprimer Mention « non officielle »");
  await expect(removeNotice).toBeEnabled();
  for (const each of await masks(page).all()) await each.click();
  await expect.poll(() => alpha(page, 1300, 2000)).toBe(0);
  await button(page, "Agrandir l'aperçu").click();
  const large = page.getByRole("dialog").getByRole("img");
  await expect(large).toBeVisible();
  const ink = () =>
    large.evaluate((image: HTMLImageElement) => {
      const sheet = document.createElement("canvas");
      sheet.width = 580;
      sheet.height = 76;
      const pen = sheet.getContext("2d");
      pen?.drawImage(image, -820, -1956);
      return pen
        ?.getImageData(0, 0, 580, 76)
        .data.filter((value, at) => at % 4 === 3 && value > 200).length;
    });
  expect(await ink()).toBeGreaterThan(1000);
  await page.keyboard.press("Escape");
  await removeNotice.click();
  await expect(row(page, "Mention « non officielle »")).toHaveCount(0);
  await button(page, "Annuler").click();
  await expect(removeNotice).toBeVisible();
  await removeNotice.click();
  await page.waitForTimeout(600);
  await page.reload();
  await expect(row(page, "Nom")).toBeVisible();
  await expect(removeNotice).toHaveCount(0);
  await button(page, "Agrandir l'aperçu").click();
  await expect(large).toBeVisible();
  expect(await ink()).toBe(0);
  await page.keyboard.press("Escape");
  await page.getByText("Ajouter une partie de carte").click();
  await button(page, "Ajouter : Mention « non officielle »").click();
  await expect(removeNotice).toBeEnabled();
});

test("118 : seuls les réglages de la partie choisie se montrent, et un clic à côté les referme", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await start(page);
  await expect(page.getByText("Présentation", { exact: true })).toBeVisible();
  await row(page, "Nom").click();
  await expect(field(page, "Nom")).toBeVisible();
  await expect(page.getByText("Présentation", { exact: true })).toHaveCount(0);
  await expect(field(page, "Artiste")).toHaveCount(0);
  const box = await canvas(page).boundingBox();
  await page.mouse.click((box?.x ?? 0) - 15, (box?.y ?? 0) + 200);
  await expect(row(page, "Nom")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Présentation", { exact: true })).toBeVisible();
  await row(page, "Nom").click();
  await page.keyboard.press("Escape");
  await expect(row(page, "Nom")).toHaveAttribute("aria-pressed", "false");
});

test("119 : un texte de la carte prend un contour de sa couleur, une police et une taille en pixels", async ({
  page,
}) => {
  await start(page);
  await row(page, "Nom").click();
  const green = () =>
    canvas(page).evaluate((each) => {
      const { data = [] } =
        (each as HTMLCanvasElement).getContext("2d")?.getImageData(50, 50, 400, 55) ?? {};
      let count = 0;
      for (let at = 0; at < data.length; at += 4)
        if (data[at] === 11 && data[at + 1] === 122 && data[at + 2] === 69) count += 1;
      return count;
    });
  expect(await green()).toBe(0);
  await page.getByText("Contour", { exact: true }).click();
  await page
    .getByRole("group", { name: "Couleur du contour" })
    .getByRole("button", { name: "Vert" })
    .click();
  await expect.poll(green).toBeGreaterThan(20);
  const thin = await green();
  await slider(page, "Épaisseur du contour").fill("14");
  await expect.poll(green).toBeGreaterThan(thin);

  const mark = page.getByTestId("mark");
  const height = async () => (await mark.boundingBox())?.height ?? 0;
  const before = await height();
  await slider(page, "Taille de la police").fill("50");
  await expect.poll(height).toBeLessThan(before * 0.7);
  await page.getByText("Taille automatique").click();
  await expect.poll(height).toBeCloseTo(before, 0);
  const width = async () => (await mark.boundingBox())?.width ?? 0;
  const plain = await width();
  await page.getByRole("combobox", { name: "Police" }).click();
  await page.getByRole("option", { name: "Cinzel Decorative" }).click();
  await expect.poll(width).toBeGreaterThan(plain * 1.05);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("127 : survoler une police la montre sur la carte, et la quitter rend celle d'avant", async ({
  page,
}) => {
  await start(page);
  await row(page, "Nom").click();
  const mark = page.getByTestId("mark");
  const width = async () => Math.round((await mark.boundingBox())?.width ?? 0);
  const plain = await width();
  const list = page.getByRole("combobox", { name: "Police" });
  const wide = page.getByRole("option", { name: "Cinzel Decorative" });
  await list.click();
  await wide.hover();
  await expect.poll(width).toBeGreaterThan(plain * 1.05);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // La souris s'en va : rien n'a changé.
  await canvas(page).hover();
  await expect.poll(width).toBe(plain);
  await wide.hover();
  await expect.poll(width).toBeGreaterThan(plain * 1.05);
  await page.keyboard.press("Escape");
  await expect(wide).toBeHidden();
  await expect.poll(width).toBe(plain);
  await expect(list).toContainText("Police d'origine");

  // Au clavier : les flèches montrent, Entrée garde, et « Annuler » revient d'un coup.
  await page.keyboard.press("Enter");
  await page.keyboard.press("c");
  await page.keyboard.press("c");
  await expect.poll(width).toBeGreaterThan(plain * 1.05);
  await page.keyboard.press("Enter");
  await expect(list).toContainText("Cinzel Decorative");
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect.poll(width).toBe(plain);
});

test("128 : un bouton n'affiche que ce calque, et le même bouton rend les autres", async ({
  page,
}) => {
  await start(page);
  const hide = (name: string) => page.getByRole("button", { name: `Masquer ${name}`, exact: true });
  const only = (name: string) =>
    page.getByRole("button", { name: `Afficher seulement ${name}`, exact: true });
  await hide("Type").click();
  await only("Illustration").click();
  await expect(only("Illustration")).toHaveAttribute("aria-pressed", "true");
  await expect(hide("Illustration")).toHaveAttribute("aria-pressed", "false");
  await expect(hide("Nom")).toHaveAttribute("aria-pressed", "true");
  await expect(hide("Bord")).toHaveAttribute("aria-pressed", "true");

  // D'un calque à l'autre, puis retour : ce qui était masqué avant l'est encore.
  await only("Nom").click();
  await expect(hide("Nom")).toHaveAttribute("aria-pressed", "false");
  await expect(hide("Illustration")).toHaveAttribute("aria-pressed", "true");
  await only("Nom").click();
  await expect(hide("Illustration")).toHaveAttribute("aria-pressed", "false");
  await expect(hide("Bord")).toHaveAttribute("aria-pressed", "false");
  await expect(hide("Type")).toHaveAttribute("aria-pressed", "true");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("133 + 134 : une ambiance change l'illustration seule, se règle, s'annule et reste sur la carte finale", async ({
  page,
}) => {
  await start(page);
  const input = page.locator('input[type=file][aria-label="Choisir l\'illustration"]');
  await chooseArt(page);
  await input.setInputFiles("tests/fixtures/portrait.png");
  await expect(page.getByText(/^Illustration à \d+ DPI$/)).toBeVisible();
  const light = async (x: number, y: number) =>
    (await pixel(page, x, y)).split(",").reduce((sum, each) => sum + Number(each), 0);
  const corner = () => light(125, 250);
  const before = await corner();
  const frame = await pixel(page, 750, 1230);
  expect(before).toBeGreaterThan(60);

  await page.getByText("Ombre autour", { exact: true }).click();
  await expect.poll(corner).toBeLessThan(before * 0.6);
  expect(await pixel(page, 750, 1230)).toBe(frame);
  await page.getByRole("textbox", { name: "Vignettage noir" }).fill("0");
  await expect.poll(corner).toBe(before);
  await expect(page.getByRole("radio", { name: "Aucune" })).toBeChecked();

  await page.getByText("Noir et blanc", { exact: true }).click();
  const grey = async () => new Set((await pixel(page, 750, 690)).split(",")).size;
  await expect.poll(grey).toBe(1);
  await page.getByText("Feu", { exact: true }).click();
  await expect(page.getByRole("group", { name: "Couleur de la lueur" })).toBeVisible();
  await expect.poll(grey).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect.poll(grey).toBe(1);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Le brouillon garde les effets, et l'image finale les porte à 600 DPI.
  await page.reload();
  await expect.poll(grey).toBe(1);
  await field(page, "Nom").fill("Gris");
  await button(page, "Garder sans l'ajouter").click();
  const kept = page.locator('img[src^="blob:"]').first();
  await expect(kept).toBeVisible();
  const final = await kept.evaluate(async (each) => {
    const image = each as HTMLImageElement;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const context = new OffscreenCanvas(width, height).getContext("2d");
    context?.drawImage(image, 0, 0);
    const [red, green, blue] = context?.getImageData(width / 2, height / 3, 1, 1).data ?? [];
    return { isGrey: red === green && green === blue, width };
  });
  expect(final).toEqual({ isGrey: true, width: 1500 });
});
