import { describe, expect, it } from "vitest";
import { type BrowserTranslator, translateCardText } from "../src/adapters/translate.ts";
import { frenchKeywords, frenchTypeLine, frenchUsage } from "../src/domain/french.ts";

const wait = async () => undefined;
/** Un service qui met « fr: » devant chaque demande, ou répond ce qu'on lui dit. */
function site(answer: (text: string) => object | number = (q) => ok(`fr:${q}`)) {
  const asked: string[] = [];
  const fetch = (async (url: string) => {
    const text = new URL(url).searchParams.get("q") ?? "";
    asked.push(text);
    const reply = answer(text);
    return typeof reply === "number" ? new Response("", { status: reply }) : Response.json(reply);
  }) as typeof globalThis.fetch;
  return { asked, options: { to: "fr" as const, fetch, wait, browser: null } };
}
const ok = (translatedText: string) => ({ responseStatus: 200, responseData: { translatedText } });
const card = (more: object = {}) => ({ name: "", typeText: "", rules: "", flavor: "", ...more });

describe("93 : le lexique", () => {
  it("écrit les lignes de type comme les cartes imprimées", () => {
    const lines = {
      "Legendary Creature — Human Ninja": "Créature légendaire : humain et ninja",
      "Artifact Creature — Golem": "Créature-artefact : golem",
      "Basic Snow Land — Forest": "Terrain neigeux de base : forêt",
      "Legendary Snow Creature — Time Lord Doctor":
        "Créature neigeuse légendaire : time lord et docteur",
      "Legendary Planeswalker — Ugin": "Planeswalker légendaire : Ugin",
      "Token Artifact — Treasure": "Artefact-jeton : trésor",
      "Token Artifact Creature — Construct": "Créature-artefact-jeton : construction",
      "Token Land Creature — Forest Dryad": "Créature-terrain-jeton : forêt et dryade",
      "Land — Urza's Power-Plant": "Terrain : centrale énergétique d'Urza",
      "Artifact — Spacecraft": "Artefact : vaisseau spatial",
      Instant: "Éphémère",
      "Creature — Blorb": "Créature : Blorb",
      "Carte inventée": "Carte inventée",
    };
    for (const [english, french] of Object.entries(lines))
      expect(frenchTypeLine(english)).toBe(french);
  });

  it("traduit une suite de capacités, et rien d'autre", () => {
    expect(frenchKeywords("Flying, first strike, ward {2}")).toBe("Vol, initiative, parade {2}");
    expect(frenchKeywords("Ninjutsu {1}{U}")).toBe("Ninjutsu {1}{U}");
    expect(frenchKeywords("Draw a card.")).toBeNull();
    expect(frenchKeywords("")).toBeNull();
  });

  it("corrige les mots d'un traducteur ordinaire", () => {
    const texts = {
      "{T} : Détapotez la créature ciblée. Elle gagne le vol.":
        "{T} : Dégagez une créature ciblée. Elle acquiert le vol.",
      "Chaque fois qu'elle attaque, placez un compteur +1/+1 sur elle.":
        "À chaque fois qu'elle attaque, mettez un marqueur +1/+1 sur elle.",
      "{1} : Ajouter {C}. Contrez le sort ciblé.": "{1} : Ajoutez {C}. Contrecarrez un sort ciblé.",
      "Lorsqu'il entre en jeu, il inflige 2 dégâts.":
        "Quand il arrive sur le champ de bataille, il inflige 2 blessures.",
      "Créez deux jetons de créature Gobelin 1/1 rouges avec la célérité.":
        "Créez deux jetons de créature 1/1 rouge Gobelin avec la célérité.",
      "Créez un jeton de créature Soldat blanc 1/1.":
        "Créez un jeton de créature 1/1 blanche Soldat.",
      "Vous gagnez 3 points de vie.": "Vous gagnez 3 points de vie.",
      "Chaque fois qu'un Ninja attaque, placez deux compteurs de charge sur le véhicule.":
        "À chaque fois qu'un ninja attaque, mettez deux marqueurs « charge » sur le véhicule.",
      "Quand vous lancez un sort d'instant ou de sorcellerie, créez un jeton de créature 1/1 rouge Élémentaire.":
        "Quand vous lancez un sort d'éphémère ou de rituel, créez un jeton de créature 1/1 rouge Élémental.",
    };
    for (const [raw, french] of Object.entries(texts)) expect(frenchUsage(raw)).toBe(french);
    expect(frenchUsage("égal à son coût de mana", "its mana value")).toBe(
      "égal à sa valeur de mana",
    );
  });
});

describe("93 : la traduction d'une carte", () => {
  it("garde les lignes, les symboles et les italiques, et ne demande pas ce qu'elle sait", async () => {
    const { asked, options } = site((q) =>
      ok(
        { "Ring, the One": "Anneau, l'Unique", "{T}: {SELF} shines.": "{T}\u00a0: {SELF} brille." }[
          q
        ] ?? q,
      ),
    );
    const steps: number[] = [];
    const rules = "Flying, vigilance\n{T}: Ring shines.\n{T}: Add {C}{C}.";
    const translated = await translateCardText(
      card({ name: "Ring, the One", typeText: "Artifact", rules, flavor: "*Old.*" }),
      { ...options, onProgress: (value) => steps.push(value) },
    );
    expect(translated).toEqual({
      name: "Anneau, l'Unique",
      typeText: "Artefact",
      rules: "Vol, vigilance\n{T} : Anneau brille.\n{T}: Add {C}{C}.",
      flavor: "*Old.*",
      source: "site",
    });
    expect(asked).not.toContain("Flying, vigilance");
    expect(steps.at(-1)).toBe(1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it("laisse en anglais une ligne dont un symbole s'est perdu", async () => {
    const { options } = site(() => ok("Payez deux."));
    const translated = await translateCardText(card({ rules: "Pay {2} now." }), options);
    expect(translated?.rules).toBe("Pay {2} now.");
  });

  it("découpe un long texte sous 500 octets, et préfère la machine aux contributions", async () => {
    const sentence = "Each player draws a card, then discards a card at random — yes. ";
    const { asked, options } = site((q) => ({
      ...ok("Une contribution."),
      matches: [
        { translation: "Une contribution.", "created-by": "MateCat" },
        { translation: q.replaceAll("Each", "Chaque"), "created-by": "MT!" },
      ],
    }));
    const flavor = Array.from({ length: 20 }, (_, index) => sentence + index).join(". ");
    const translated = await translateCardText(card({ flavor }), options);
    expect(asked.length).toBeGreaterThan(2);
    for (const text of asked)
      expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(500);
    expect(translated?.flavor).toBe(flavor.replaceAll("Each", "Chaque"));
  });

  it("s'arrête à la limite du jour ou à une panne, sans insister", async () => {
    const limits = [
      429,
      { ...ok("MYMEMORY WARNING: YOU USED ALL") },
      { ...ok("x"), responseStatus: "429" },
    ];
    for (const [index, reply] of limits.entries()) {
      const { asked, options } = site(() => reply);
      expect(
        await translateCardText(card({ name: `Limit ${index}`, flavor: "Later." }), options),
      ).toBeNull();
      expect(asked).toHaveLength(1);
    }
  });

  it("le navigateur d'abord, le site seulement s'il ne sait pas", async () => {
    const browser = (state: string, translate = async (text: string) => `nav:${text}`) =>
      ({
        availability: async () => state,
        create: async ({ monitor }) => {
          const target = new EventTarget();
          monitor(target);
          target.dispatchEvent(Object.assign(new Event("downloadprogress"), { loaded: 0.5 }));
          return { translate, destroy: () => undefined };
        },
      }) as BrowserTranslator;
    const read = async (name: string, translator: BrowserTranslator) => {
      const { asked, options } = site();
      const steps: number[] = [];
      const done = await translateCardText(card({ name }), {
        ...options,
        browser: translator,
        onProgress: (value) => steps.push(value),
      });
      return { source: done?.source, name: done?.name, asked: asked.length, first: steps[0] };
    };
    expect(await read("Here", browser("downloadable"))).toEqual({
      source: "browser",
      name: "nav:Here",
      asked: 0,
      first: 0.25,
    });
    expect(await read("There", browser("unavailable"))).toMatchObject({ source: "site", asked: 1 });
    const broken = browser("available", () => Promise.reject(new Error("panne")));
    expect(await read("Broken", broken)).toMatchObject({ source: "site", asked: 1 });
  });

  it("un abandon demandé arrête tout", async () => {
    const { asked, options } = site();
    const signal = AbortSignal.abort();
    await expect(
      translateCardText(card({ name: "Stop" }), { ...options, signal }),
    ).rejects.toThrow();
    expect(asked).toEqual([]);
  });
});
