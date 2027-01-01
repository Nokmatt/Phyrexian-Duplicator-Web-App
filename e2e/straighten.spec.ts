import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/** Une carte à quatre couleurs, photographiée de travers sur une table claire. */
async function photo(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1000;
    const context = canvas.getContext("2d");
    if (!context) return "";
    context.fillStyle = "#d8d4cc";
    context.fillRect(0, 0, 900, 1000);
    context.translate(450, 500);
    context.rotate(0.15);
    for (const [index, color] of ["#c00000", "#00a000", "#0000c0", "#000000"].entries()) {
      context.fillStyle = color;
      context.fillRect(index % 2 ? 0 : -250, index > 1 ? 0 : -349, 250, 349);
    }
    return canvas.toDataURL("image/jpeg", 0.95).split(",")[1] ?? "";
  });
  return { name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(data, "base64") };
}

for (const width of [320, 1280])
  test(`64 E1+E2 : une photo de travers se remet à plat à ${width} px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/incubator");
    await page.getByText("Partir d'une image").click();
    const file = await photo(page);
    await page
      .locator('input[type=file][aria-label="Choisir une image : Image de la carte"]')
      .setInputFiles(file);
    await page.getByRole("button", { name: "Redresser la photo" }).click();
    const panel = page.getByRole("region", { name: "Redresser la photo" });
    await expect(panel.getByRole("button", { name: "Coin haut gauche" })).toBeFocused();
    // Les coins ont été trouvés seuls : le premier n'est plus à sa place de départ.
    const left = () =>
      panel
        .getByRole("button", { name: "Coin haut gauche" })
        .evaluate((handle) => Number.parseFloat((handle as HTMLElement).style.left));
    await expect.poll(left).toBeGreaterThan(20);
    const before = await left();
    await page.keyboard.press("ArrowRight");
    await expect.poll(left).toBeCloseTo(before + 0.5, 3);
    await page.keyboard.press("ArrowLeft");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await panel.getByRole("button", { name: "Mettre à plat" }).click();
    await expect(panel).toHaveCount(0);
    const colors = await page
      .getByRole("button", { name: "Changer l'image : Image de la carte" })
      .locator("img")
      .evaluate(async (image: HTMLImageElement) => {
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d");
        context?.drawImage(image, 0, 0);
        const at = (x: number, y: number) =>
          [...(context?.getImageData(x * canvas.width, y * canvas.height, 1, 1).data ?? [])].map(
            (value) => (value > 110 ? 1 : 0),
          );
        return [at(0.05, 0.05), at(0.95, 0.05), at(0.05, 0.95), at(0.95, 0.95)].map((each) =>
          each.slice(0, 3).join(""),
        );
      });
    expect(colors).toEqual(["100", "010", "001", "000"]);
  });

test("64 E3 : des coins croisés ne s'appliquent pas, et on peut renoncer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1600 });
  await page.goto("/incubator");
  await page.getByText("Partir d'une image").click();
  const file = await photo(page);
  await page
    .locator('input[type=file][aria-label="Choisir une image : Image de la carte"]')
    .setInputFiles(file);
  await page.getByRole("button", { name: "Redresser la photo" }).click();
  const handle = page.getByRole("button", { name: "Coin haut gauche" });
  const loupe = page.locator('[class*="loupe"]');
  // Un autre coin que celui qui a le focus : le quitter ne cache pas la loupe du nouveau.
  await page.getByRole("button", { name: "Coin bas droit" }).hover();
  await page.mouse.down();
  await expect(loupe).toBeVisible();
  await page.mouse.up();
  await handle.hover();
  await page.mouse.down();
  // Mesuré ici : `hover` a pu faire défiler la page.
  const target = await page.getByRole("button", { name: "Coin bas droit" }).boundingBox();
  if (!target) throw new Error("coin absent");
  await page.mouse.move(target.x + 60, target.y + 60, { steps: 5 });
  // 71 : pendant le geste, une loupe montre le coin que le doigt cache.
  await expect(loupe).toBeVisible();
  await page.mouse.up();
  await expect(loupe).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("ne forment pas une carte");
  await expect(page.getByRole("button", { name: "Mettre à plat" })).toBeDisabled();
  await page.getByRole("button", { name: "Garder l'image comme avant" }).click();
  await expect(page.getByRole("button", { name: "Redresser la photo" })).toBeVisible();
});
