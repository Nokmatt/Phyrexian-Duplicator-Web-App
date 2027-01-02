import { expect, it } from "vitest";
import { searchCards } from "../src/adapters/card-search.ts";
import { isSameName, rankByName } from "../src/domain/closest-name.ts";

const raw = (name: string, printed?: string) => ({
  id: name,
  name,
  ...(printed && { printed_name: printed }),
  set: "isd",
  collector_number: "1",
  lang: printed ? "fr" : "en",
  image_uris: {
    normal: "https://cards.scryfall.io/normal/a.jpg",
    png: "https://cards.scryfall.io/png/a.png",
  },
});
const site = (answer: (q: string) => unknown[]) => {
  const asked: string[] = [];
  const send = (async (url: string) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith("/named")) return new Response("{}", { status: 404 });
    const q = searchParams.get("q") ?? "";
    asked.push(q);
    return Response.json({ data: answer(q) });
  }) as typeof fetch;
  return { asked, options: { fetch: send, wait: async () => {} } };
};

it("114 E1 : « lance rage » retrouve Lance-rage, quels que soient le tiret et la casse", async () => {
  for (const typed of ["lance rage", "Lance-Rage", "Lance\u2011rage", "LANCE - RAGE"]) {
    expect(isSameName(typed, "Lance-rage")).toBe(true);
    const { asked, options } = site(() => [
      raw("Enraged Flamecaster", "Lanceflamme enragé"),
      raw("Rage Thrower", "Lance-rage"),
    ]);
    const [first] = await searchCards(typed, options);
    expect(first).toMatchObject({ name: "Lance-rage", card: { name: "Rage Thrower" } });
    expect(asked[0]?.toLowerCase()).toContain("name:lance name:rage");
  }
});

it("114 E2 : une faute de frappe propose la carte la plus proche, sur demande seulement", async () => {
  const answer = (q: string) =>
    q.includes("lanse")
      ? []
      : [raw("Gift of Wrath", "Don de rage"), raw("Rage Thrower", "Lance-rage")];
  const typing = site(answer);
  expect(await searchCards("lanse-rage", typing.options)).toEqual([]);
  expect(typing.asked).toHaveLength(1);
  const [first] = await searchCards("lanse-rage", { ...site(answer).options, isDeep: true });
  expect(first?.name).toBe("Lance-rage");
});

it("114 E1 : le début du nom passe avant les mots qui le contiennent", () => {
  const names = ["Lancers en-Kor", "Don de lance", "Lance-rage"].map((name) => ({ names: [name] }));
  expect(rankByName("lance r", names).map(({ names: [name] }) => name)[0]).toBe("Lance-rage");
});
