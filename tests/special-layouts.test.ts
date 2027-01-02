import { describe, expect, it } from "vitest";
import { layoutText } from "../src/domain/card-text.ts";
import { frenchToken } from "../src/domain/french.ts";
import { isPresent } from "../src/domain/parts.ts";
import {
  adventureOf,
  artBox,
  basicSymbol,
  classLevels,
  dotColors,
  EMPTY_SCENE,
  isDarkPart,
  levelBands,
  markSpot,
  moveArt,
  otherFaceBox,
  sagaChapters,
  sagaPanels,
  sceneBoxes,
  sheetSize,
  uprightBox,
} from "../src/domain/scene.ts";

describe("97 E1 : les chapitres d'une saga", () => {
  it("sépare le rappel, les chapitres seuls et ceux qui partagent un texte", () => {
    const rules =
      "(Ajoutez un marqueur.)\nI, II — Piochez une carte.\nIII — Gagnez 3 points de vie.";
    expect(sagaChapters({ layout: "column", rules })).toEqual([
      { numbers: [], text: "(Ajoutez un marqueur.)" },
      { numbers: ["I", "II"], text: "Piochez une carte." },
      { numbers: ["III"], text: "Gagnez 3 points de vie." },
    ]);
  });
  it("ne change rien à une classe, ni à un cadre ordinaire", () => {
    expect(sagaChapters({ layout: "column", rules: "Niveau 2" })).toBeNull();
    expect(sagaChapters({ layout: "framed", rules: "I — Piochez une carte." })).toBeNull();
  });
  it("met le texte à gauche et l'illustration à droite", () => {
    const { art, text } = sceneBoxes({ layout: "column", rules: "I — Piochez une carte." });
    expect(text.x + text.width).toBeLessThanOrEqual(art.x);
  });
});

describe("130 : une créature-saga, une classe, une montée de niveau", () => {
  it("E1 : rappel en haut, chapitres à gauche, le reste sous le type", () => {
    const rules =
      "(Ajoutez un marqueur.)\nI, II — Croc — Piochez une carte.\nIII — Gagnez 3 points de vie.\nVol";
    const scene = { layout: "column", rules, stats: "3/2" } as const;
    const panels = sagaPanels(scene);
    expect(panels).toMatchObject({
      intro: "(Ajoutez un marqueur.)",
      rows: [
        { numbers: ["I", "II"], text: "*Croc —* Piochez une carte." },
        { numbers: ["III"], text: "Gagnez 3 points de vie." },
      ],
      rest: "Vol",
    });
    const { art, type, text } = sceneBoxes(scene);
    expect(art.x).toBeGreaterThan(panels?.panel.x ?? 0);
    expect(art.y + art.height).toBeLessThan(type.y);
    expect(type.y + type.height).toBeLessThan(text.y);
    expect(sagaPanels({ ...scene, stats: "" })).toBeNull();
  });
  it("E2 : chaque niveau d'une classe a son prix et son texte", () => {
    const rules = "(Rappel.)\nVol\n{3}{W} : Niveau 2\nPiochez une carte.\n{4}{W}: Level 3\nFin.";
    expect(classLevels({ layout: "column", rules })).toEqual([
      { cost: "", label: "", text: "(Rappel.)\nVol" },
      { cost: "{3}{W}", label: "Niveau 2", text: "Piochez une carte." },
      { cost: "{4}{W}", label: "Level 3", text: "Fin." },
    ]);
    expect(classLevels({ layout: "column", rules: "I — Piochez une carte." })).toBeNull();
  });
  it("Mage d'écho garde son illustration et ses trois valeurs même sur des lignes compactes", () => {
    const scene = {
      layout: "framed",
      era: "2003",
      rules: "Montée de niveau {1}{U}\nNIVEAU 2–3 2/4\nCopiez.\nNIVEAU 4+\n2/5\nCopiez deux fois.",
      stats: "2/3",
    } as const;
    const bands = levelBands(scene);
    expect(bands?.map((b) => b.stats)).toEqual(["2/3", "2/4", "2/5"]);
    expect(sceneBoxes(scene).art).toEqual(sceneBoxes({ ...scene, rules: "" }).art);
    for (const band of bands ?? []) expect(band.tag.x + band.tag.width).toBeLessThan(band.power.x);
  });
  it("E3 : trois bandes, chacune avec sa force et son endurance", () => {
    const rules = "Montée de niveau {1}{R}\nNIVEAU 1-5\n6/6\nNIVEAU 6+\n6/6\nVol";
    const scene = { layout: "framed", rules, stats: "3/3" } as const;
    const bands = levelBands(scene) ?? [];
    expect(bands.map(({ word, range, stats, text }) => [word, range, stats, text])).toEqual([
      ["", "", "3/3", "Montée de niveau {1}{R}"],
      ["NIVEAU", "1-5", "6/6", ""],
      ["NIVEAU", "6+", "6/6", "Vol"],
    ]);
    // La force de départ monte dans sa bande.
    expect(sceneBoxes(scene).stats).toEqual(bands[0]?.power);
    expect(levelBands({ layout: "framed", rules: "Vol", stats: "3/3" })).toBeNull();
  });
});

describe("97 E2 : le symbole d'un terrain de base", () => {
  const scene = { typeText: "Terrain de base : forêt", rules: "", flavor: "" };
  it("suit le type, en français comme en anglais", () => {
    expect(basicSymbol(scene)).toBe("{G}");
    expect(basicSymbol({ ...scene, typeText: "Basic Snow Land — Island" })).toBe("{U}");
  });
  it("laisse la place au texte, et ne se montre pas ailleurs", () => {
    expect(basicSymbol({ ...scene, rules: "{T} : Ajoutez {G}." })).toBeNull();
    expect(basicSymbol({ ...scene, typeText: "Terrain : forêt" })).toBeNull();
    expect(basicSymbol({ ...scene, typeText: "Terrain de base" })).toBeNull();
  });
});

describe("97 E3 : un jeton", () => {
  const typeAt = (rules: string) => sceneBoxes({ layout: "token", rules }).type.y;
  it("descend son type quand le texte est court ou absent", () => {
    const long = Array(5).fill("Une capacité assez longue pour prendre une ligne.").join("\n");
    expect(typeAt("")).toBeGreaterThan(typeAt("Vol"));
    expect(typeAt("Vol")).toBeGreaterThan(typeAt(long));
  });
  it("écrit son nom en clair, sauf s'il est blanc", () => {
    expect(isDarkPart({ layout: "token", color: "green", cost: "" }, "name")).toBe(true);
    expect(isDarkPart({ layout: "token", color: "white", cost: "" }, "name")).toBe(false);
    expect(isDarkPart({ layout: "token", color: "green", cost: "" }, "type")).toBe(false);
  });
});

describe("99 : une aventure", () => {
  const rules = "Vol\nChapardage {1}{U} — Éphémère : aventure\nRenvoyez une cible.";
  it("sépare la créature de son sort", () => {
    expect(adventureOf({ layout: "framed", rules })).toEqual({
      name: "Chapardage",
      cost: "{1}{U}",
      type: "Éphémère : aventure",
      text: "Renvoyez une cible.",
      main: "Vol",
    });
  });
  it("laisse les autres textes et les autres présentations comme ils sont", () => {
    expect(adventureOf({ layout: "framed", rules: "Kick {1}{U} — Instant" })).toBeNull();
    expect(adventureOf({ layout: "column", rules })).toBeNull();
  });
});

describe("100 : le cadre sombre", () => {
  const scene = { color: "gold", cost: "", isInverted: true } as const;
  it("écrit tout en clair, au dessin récent seulement", () => {
    expect(isDarkPart({ ...scene, layout: "framed" }, "text")).toBe(true);
    expect(isDarkPart({ ...scene, layout: "framed", era: "1997" }, "text")).toBe(false);
    expect(isDarkPart({ ...scene, layout: "framed", isInverted: false }, "text")).toBe(false);
  });
});

describe("101 E3 : un jeton courant se traduit sans service", () => {
  const token = (name: string, typeText: string, rules = "", flavor = "") =>
    frenchToken({ name, typeText, rules, flavor });
  it("prend son sous-type pour nom, et le texte des vrais jetons", () => {
    expect(token("Saproling", "Token Creature — Saproling")?.name).toBe("Saprobionte");
    expect(
      token(
        "Treasure",
        "Token Artifact — Treasure",
        "{T}, Sacrifice this token: Add one mana of any color.",
      ),
    ).toEqual({
      name: "Trésor",
      typeText: "Artefact-jeton : trésor",
      rules: "{T}, sacrifiez ce jeton : Ajoutez un mana de la couleur de votre choix.",
    });
    expect(token("Angel", "Token Creature — Angel", "Flying, vigilance")?.rules).toBe(
      "Vol, vigilance",
    );
  });
  it("laisse les autres au traducteur", () => {
    expect(token("Boo", "Token Legendary Creature — Hamster", "Trample, haste")).toBeNull();
    expect(token("Saproling", "Creature — Saproling")).toBeNull();
    expect(token("Angel", "Token Creature — Angel", "Draw a card.")).toBeNull();
  });
});

describe("105 : l'art étendu", () => {
  it("va d'un côté à l'autre, et la ligne de type devient sombre", () => {
    expect(artBox({ layout: "extendedArt" })).toMatchObject({ x: 0, width: 1500 });
    const scene = { layout: "extendedArt", color: "red", cost: "" } as const;
    expect(isDarkPart(scene, "type")).toBe(true);
    expect(isDarkPart(scene, "name")).toBe(false);
    expect(isDarkPart(scene, "text")).toBe(false);
  });
});

describe("108 : une bataille couchée", () => {
  const scene = { layout: "battle" } as const;
  it("tient sur une feuille couchée, son nom le long du bord gauche de la carte", () => {
    expect(sheetSize(scene)).toEqual({ width: 2100, height: 1500 });
    const { name } = sceneBoxes(scene);
    const upright = uprightBox(scene, name);
    expect(upright.height).toBe(name.width);
    expect(upright.x + upright.width).toBeLessThan(300);
    expect(upright.y + upright.height).toBeLessThan(2100);
  });
  it("suit le doigt : descendre sur la carte va vers la gauche de l'illustration", () => {
    const art = { zoom: 2, x: 0, y: 0 };
    const image = { width: 2000, height: 1500 };
    const right = moveArt(image, { ...scene, art }, 0, -100);
    expect(right.x).toBeLessThan(0);
    expect(right.y).toBeCloseTo(0);
  });
});

describe("110 : une carte double face", () => {
  const scene = (sideMark: typeof EMPTY_SCENE.sideMark) => ({ ...EMPTY_SCENE, sideMark });
  it("E1 : met la flèche à gauche au recto, à droite au verso, et rien sur une carte simple", () => {
    const { name } = sceneBoxes(EMPTY_SCENE);
    expect(markSpot(scene("triangle")).x).toBeLessThan(name.x + 100);
    expect(markSpot(scene("back")).x).toBeGreaterThan(name.x + name.width - 100);
    expect(isPresent(scene("triangle"), "sideMark")).toBe(true);
    expect(isPresent(EMPTY_SCENE, "sideMark")).toBe(false);
  });
  it("E2 : rappelle l'autre face à droite du texte, ou en bas à gauche", () => {
    const { text } = sceneBoxes(EMPTY_SCENE);
    expect(otherFaceBox(scene("triangle")).x).toBeGreaterThan(text.x + text.width / 2);
    expect(otherFaceBox(scene("modalFront")).x).toBeLessThan(text.x);
  });
  it("E2 : le texte contourne ce qui le gêne à sa hauteur", () => {
    const word = [{ text: "mot", italic: false, symbol: false }];
    const words = [Array(8).fill(word)];
    const measure = ({ text }: { text: string }) => (text === " " ? 0 : 100);
    const count = (width: number | ((y: number) => number)) =>
      layoutText(words, 10, width, measure).lines.map(({ pieces }) => pieces.length);
    expect(count(400)).toEqual([4, 4]);
    expect(count((y) => (y === 0 ? 200 : 400))).toEqual([2, 4, 2]);
  });
  it("E3 : un verso s'écrit en clair, et montre ses couleurs", () => {
    expect(isDarkPart(scene("back"), "name")).toBe(true);
    expect(isDarkPart(scene("back"), "text")).toBe(false);
    expect(isDarkPart(scene("triangle"), "name")).toBe(false);
    expect(dotColors({ colorDot: "rbrx" })).toEqual(["red", "black"]);
  });
});
