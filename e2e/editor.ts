import { expect, type Page } from "@playwright/test";

/** Referme les réglages de l'élément choisi : ceux de la carte entière reviennent. */
export async function wholeCard(page: Page) {
  const close = page.getByRole("button", { name: "Toute la carte" });
  if (await close.isVisible()) await close.click();
  await expect(close).toHaveCount(0);
}
/** Déplie un groupe de réglages de la carte entière. */
async function unfold(page: Page, name: string) {
  await wholeCard(page);
  const group = page.locator("details", { hasText: name }).last();
  if ((await group.getAttribute("open")) === null)
    await page.getByText(name, { exact: true }).click();
}
export const openTexts = (page: Page) => unfold(page, "Tous les textes");
export const openFinish = (page: Page) => unfold(page, "Couleurs et finitions");
/** Une personne qui a déjà déplié ces groupes : ils le restent pendant toute sa visite. */
export const keepUnfolded = (page: Page) =>
  page.addInitScript(() =>
    sessionStorage.setItem("phyrexian-foundry-unfolded", '{"texts":true,"finish":true}'),
  );
/** Ouvre les réglages de l'illustration. */
export const chooseArt = (page: Page) =>
  page.getByRole("button", { name: "Illustration", exact: true }).click();
