import { expect, test } from "@playwright/test";

const raw = (name: string) => ({
  id: name,
  name,
  set: "cmm",
  collector_number: "1",
  lang: "fr",
  mana_cost: "{1}",
  image_uris: {
    normal: `https://cards.scryfall.io/normal/${encodeURIComponent(name)}.jpg`,
    png: `https://cards.scryfall.io/png/${encodeURIComponent(name)}.png`,
  },
});

test("deux onglets du même contexte espacent leurs demandes Scryfall de 500 ms au moins", async ({
  page,
}) => {
  const context = page.context();
  const requestTimes: number[] = [];
  await context.route("https://api.scryfall.com/**", (route) => {
    requestTimes.push(Date.now());
    if (route.request().method() === "GET") {
      return route.fulfill({ status: 404, json: {} });
    }
    const { identifiers } = route.request().postDataJSON() as {
      identifiers: { name: string }[];
    };
    return route.fulfill({
      json: { data: identifiers.map(({ name }) => raw(name)), not_found: [] },
    });
  });
  await context.route("https://cards.scryfall.io/**", (route) =>
    route.fulfill({ path: "tests/fixtures/portrait.png" }),
  );

  const second = await context.newPage();
  const prepare = async (target: typeof page, name: string) => {
    await target.goto("/");
    await target.getByLabel("Liste de cartes").fill(name);
    await target.getByRole("button", { name: "Préparer les visuels" }).click();
    await expect(target.getByText("1 carte au total")).toBeVisible();
  };
  await Promise.all([prepare(page, "Sol Ring"), prepare(second, "Island")]);

  expect(requestTimes.length).toBeGreaterThanOrEqual(2);
  const sorted = [...requestTimes].sort((a, b) => a - b);
  for (let index = 1; index < sorted.length; index += 1) {
    const current = sorted[index];
    const previous = sorted[index - 1];
    if (current === undefined || previous === undefined) continue;
    expect(current - previous).toBeGreaterThanOrEqual(500);
  }
  await second.close();
});
