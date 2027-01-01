import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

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
  await expect(field(page, "HEX")).toHaveValue("#00c800");
  await expect(page.getByRole("checkbox", { name: "Couronne de légende" })).toBeChecked();
});

test("65 E1+E2 : une carte prend la présentation d'une autre, et l'annulation la rend", async ({
  page,
}) => {
  await start(page);
  await expect(page.getByRole("combobox", { name: "Présentation d'une autre" })).toHaveCount(0);
  await page.getByText("Grande illustration").click();
  await page.getByText("Ma couleur", { exact: true }).click();
  await field(page, "HEX").fill("#00ff00");
  await button(page, "Ajouter un texte").click();
  await field(page, "Texte du calque").fill("Série");
  await button(page, "Garder sans l'ajouter").click();
  await expect(page.getByText("Essai est dans tes cartes.")).toBeVisible();

  await field(page, "Nom").fill("Seconde");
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
  await page.getByText("Mythique", { exact: true }).click();
  await expect.poll(async () => Number((await symbol()).split(",")[0])).toBeGreaterThan(180);
  await page.waitForTimeout(600);
  await page.reload();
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
  // Trop loin : la valeur la plus proche, une fois la saisie finie.
  await typed.fill("400");
  await expect(angle).toHaveValue("-45");
  await typed.press("Enter");
  await expect(angle).toHaveValue("180");
  await expect(typed).toHaveValue("180");
  await typed.press("ArrowDown");
  await expect(angle).toHaveValue("179");
  await typed.fill("abc");
  await typed.blur();
  await expect(typed).toHaveValue("179");
  await field(page, "Position horizontale %").fill("12,5");
  await field(page, "Position horizontale %").blur();
  await expect(slider(page, "Position horizontale")).toHaveValue(/^18[5-9]|190$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.screenshot({ path: "test-results/valeurs-320.png", fullPage: true });
});
