import { expect, test } from "vitest";
import {
  fitText,
  layoutText,
  type Measure,
  printedText,
  readCardText,
} from "../src/domain/card-text.ts";
import { change, MAX_HISTORY, redo, settle, startHistory, undo } from "../src/domain/history.ts";
import { textLayer } from "../src/domain/layers.ts";
import { readCost } from "../src/domain/mana.ts";
import {
  artBox,
  artCrop,
  artOnCard,
  artResolution,
  EMPTY_SCENE,
  isLongText,
  isShortText,
  isWalker,
  landColors,
  MIN_ZOOM,
  moveArt,
  SCENE_BOXES,
  type Scene,
  sceneBoxes,
  sceneColor,
  splitColors,
  withStyle,
} from "../src/domain/scene.ts";

const plain = (text: string) =>
  readCardText(text).map((words) => words.map((word) => word.map((piece) => piece.text).join("")));
/** Chaque lettre prend la moitié du corps, un symbole sa largeur entière. */
const measure: Measure = ({ text, symbol }, size) => (symbol ? size : (text.length * size) / 2);

test("55 : le coût s'écrit avec ou sans accolades", () => {
  expect(readCost("2rr")).toBe("{2}{R}{R}");
  expect(readCost(" {2}{r} {R}")).toBe("{2}{R}{R}");
  expect(readCost("10 w/u g/p")).toBe("{10}{W/U}{G/P}");
  expect(readCost("")).toBe("");
  for (const wrong of ["2é", "{2", "QQ", "{99}"]) expect(readCost(wrong)).toBeNull();
});

test("55 : la couleur du cadre suit le coût, sauf si la personne en choisit une", () => {
  expect(sceneColor({ color: "auto", cost: "2RR" })).toBe("red");
  expect(sceneColor({ color: "auto", cost: "W/U" })).toBe("gold");
  expect(sceneColor({ color: "auto", cost: "3" })).toBe("artifact");
  expect(sceneColor({ color: "land", cost: "2RR" })).toBe("land");
});

test("55 : l'illustration remplit toujours sa fenêtre, et se déplace sans la quitter", () => {
  const box = artBox(EMPTY_SCENE);
  for (const image of [
    { width: 3000, height: 400 },
    { width: 400, height: 3000 },
  ])
    for (const art of [EMPTY_SCENE.art, { zoom: 3, x: 1, y: -1 }]) {
      const crop = artCrop(image, box, art);
      expect(crop.width / crop.height).toBeCloseTo(box.width / box.height);
      expect(crop.x).toBeGreaterThanOrEqual(0);
      expect(crop.y).toBeGreaterThanOrEqual(0);
      expect(crop.x + crop.width).toBeLessThanOrEqual(image.width + 1e-6);
      expect(crop.y + crop.height).toBeLessThanOrEqual(image.height + 1e-6);
    }
  const image = { width: 3000, height: 936 };
  const moved = moveArt(image, EMPTY_SCENE, 100, 50);
  // 100 unités vers la droite montrent 100 unités de plus à gauche, et rien ne bouge en hauteur.
  expect(artCrop(image, box, EMPTY_SCENE.art).x - artCrop(image, box, moved).x).toBeCloseTo(100);
  expect(moved.y).toBe(0);
  expect(moveArt(image, EMPTY_SCENE, 1e6, 0).x).toBe(-1);
});

test("55 : la netteté annoncée est celle de l'illustration, pas du dessin", () => {
  expect(artResolution({ width: 1276, height: 936 }, EMPTY_SCENE).width).toBe(1500);
  expect(artResolution({ width: 638, height: 468 }, EMPTY_SCENE).width).toBe(750);
  const zoomed = { ...EMPTY_SCENE, art: { zoom: 2, x: 0, y: 0 } };
  expect(artResolution({ width: 1276, height: 936 }, zoomed).width).toBe(750);
  expect(artOnCard({ width: 1276, height: 936 }, zoomed)).toEqual({ width: 2552, height: 1872 });
  // Le calque agrandi étale les mêmes pixels.
  const scaled = { ...EMPTY_SCENE, parts: { art: { scale: 200 } } };
  expect(artResolution({ width: 1276, height: 936 }, scaled).width).toBe(750);
});

test("73 : sous 100 %, l'illustration entière se pose dans sa fenêtre et suit toujours le doigt", () => {
  const scene = { ...EMPTY_SCENE, art: { zoom: MIN_ZOOM, x: 0, y: 0 } };
  const box = artBox(scene);
  const image = { width: 1276, height: 936 };
  const crop = artCrop(image, box, scene.art);
  expect(crop.x).toBeLessThan(0);
  expect(crop.x + crop.width).toBeGreaterThan(image.width);
  const scale = box.width / crop.width;
  const moved = artCrop(image, box, moveArt(image, scene, 100, -50));
  // 100 unités vers la droite : le bord gauche de l'image avance d'autant dans la fenêtre.
  expect((crop.x - moved.x) * scale).toBeCloseTo(100);
  expect((crop.y - moved.y) * scale).toBeCloseTo(-50);
  // Poussée à fond, elle touche le bord sans sortir.
  const pushed = artCrop(image, box, moveArt(image, scene, 1e6, 0));
  expect(pushed.x + pushed.width).toBeCloseTo(image.width);
  // Plus petite sur la carte, elle y est plus fine.
  expect(artResolution(image, scene).width).toBe(5000);
});

test("55 : le texte garde ses paragraphes, ses symboles et ses italiques", () => {
  expect(plain("Vol, célérité\n\n{2}{R}, {T} : inflige 2 blessures.")).toEqual([
    ["Vol,", "célérité"],
    ["{2}{R},", "{T}\u00a0:", "inflige", "2", "blessures."],
  ]);
  const [words = []] = readCardText("Vol (Elle vole.) *Note* fin {");
  expect(words.map((word) => word[0]?.italic)).toEqual([false, true, true, true, false, false]);
  expect(readCardText("Un *mot*", { italic: true })[0]?.map((word) => word[0]?.italic)).toEqual([
    true,
    false,
  ]);
});

test("55 : un texte long rétrécit, puis se signale au lieu d'être coupé", () => {
  const sizes = { max: 70, min: 46, step: 2 };
  const fit = (text: string) =>
    fitText((size) => layoutText(readCardText(text), size, 1180, measure), 560, sizes);
  expect(fit("Vol")).toMatchObject({ size: 70, fits: true });
  const long = fit("mot ".repeat(110));
  expect(long.fits).toBe(true);
  expect(long.size).toBeLessThan(70);
  expect(long.lines.every(({ width }) => width <= 1180)).toBe(true);
  const endless = fit("mot ".repeat(600));
  expect(endless).toMatchObject({ size: 46, fits: false });
  expect(endless.lines.flatMap(({ pieces }) => pieces)).toHaveLength(600);
  expect(fit("m".repeat(100)).fits).toBe(false);
});

test("55 : un geste compte pour une action, quarante s'annulent, un changement oublie la suite", () => {
  let history = startHistory(0);
  for (const value of [1, 2, 3]) history = change(history, value, "zoom");
  history = change(settle(history), 4, "zoom");
  expect(undo(history).present).toBe(3);
  expect(undo(undo(history)).present).toBe(0);
  expect(undo(undo(undo(history))).present).toBe(0);
  expect(redo(undo(history)).present).toBe(4);
  expect(change(undo(history), 9, "nom").future).toEqual([]);
  for (let value = 0; value < 60; value += 1) history = change(settle(history), value, "zoom");
  expect(history.past).toHaveLength(40);
  expect(MAX_HISTORY).toBe(40);
});

test("l'apostrophe du clavier devient celle d'une carte", () => {
  expect(printedText("Jusqu'à la fin, qu'elle attaque.")).toBe("Jusqu’à la fin, qu’elle attaque.");
  expect(printedText('"Non", dit-il ("oui").')).toBe("“Non”, dit-il (“oui”).");
});

test("58 : « +1 : » en début de ligne devient un écusson, seulement si la carte a une loyauté", () => {
  const badge = (text: string) => readCardText(text, { loyalty: true })[0]?.[0]?.[0];
  for (const [text, shown] of [
    ["+1 : Piochez une carte.", "+1"],
    ["-2: Draw.", "−2"],
    ["−X : Détruisez-la.", "−X"],
    ["[0] : Dégagez.", "0"],
  ] as const)
    expect(badge(text)).toMatchObject({ text: shown, loyalty: true });
  for (const text of ["Choisissez : piochez.", "{T} : ajoutez {G}.", "1 blessure : rien."])
    expect(badge(text)?.loyalty).toBeUndefined();
  expect(readCardText("+1 : Piochez.")[0]?.[0]?.[0]?.loyalty).toBeUndefined();
});

test("65 : la présentation d'une autre carte arrive sans ses textes ni son illustration", () => {
  const source: Scene = {
    ...EMPTY_SCENE,
    name: "Modèle",
    rules: "Vol",
    layout: "fullArt",
    color: "custom",
    tint: "#123456",
    hasCrown: true,
    veil: 40,
    art: { zoom: 2, x: 1, y: 1 },
    layers: [textLayer("aaaaaaaa", "Série")],
  };
  const mine: Scene = { ...EMPTY_SCENE, name: "La mienne", cost: "{R}" };
  const styled = withStyle(mine, source, () => "bbbbbbbb");
  expect(styled).toEqual({
    ...source,
    name: "La mienne",
    cost: "{R}",
    rules: "",
    art: EMPTY_SCENE.art,
    layers: [{ ...textLayer("aaaaaaaa", "Série"), id: "bbbbbbbb" }],
  });
  expect(source.layers[0]?.id).toBe("aaaaaaaa");
});

test("66 : deux couleurs dans le coût partagent le cadre, une ou trois non", () => {
  const colors = (cost: string) => splitColors({ color: "auto", cost });
  expect(colors("1WU")).toEqual(["white", "blue"]);
  expect(colors("{B/R}{B/R}")).toEqual(["black", "red"]);
  expect(colors("2RR")).toBeNull();
  expect(colors("WUB")).toBeNull();
  expect(splitColors({ color: "gold", cost: "1WU" })).toBeNull();
});

test("69 : « Texte long » donne au texte ce que l'illustration cède, sans trou ni chevauchement", () => {
  const { art, type, text } = sceneBoxes({ layout: "longText" });
  const usual = SCENE_BOXES;
  expect(type.y - (art.y + art.height)).toBe(usual.type.y - (usual.art.y + usual.art.height));
  expect(text.y - type.y).toBe(usual.text.y - usual.type.y);
  expect(text.y + text.height).toBe(usual.text.y + usual.text.height);
  expect(text.height).toBeGreaterThan(usual.text.height * 1.5);
});

test("72 : en colonne, l'image et le texte se partagent la largeur, le type laisse la force lisible", () => {
  const { art, text, type, name } = sceneBoxes({ layout: "column" });
  expect(art.y).toBeGreaterThan(name.y + name.height);
  expect(text.x).toBeGreaterThan(art.x + art.width);
  expect(text.x + text.width).toBe(SCENE_BOXES.text.x + SCENE_BOXES.text.width);
  expect(type.y).toBeGreaterThan(text.y + text.height);
  const withStats = sceneBoxes({ layout: "column", stats: "3/3" });
  expect(withStats.type.x + withStats.type.width).toBeLessThan(withStats.stats.x);
});

test("73 : peu de texte laisse la place à l'image, et aucun texte la lui laisse toute", () => {
  const none = sceneBoxes({ layout: "shortText", stats: "1/1" });
  expect(none.text.height).toBe(0);
  expect(none.art.y + none.art.height).toBeLessThan(none.type.y);
  expect(none.type.x + none.type.width).toBeLessThan(none.stats.x);
  const some = sceneBoxes({ layout: "shortText", rules: "Vol" });
  expect(some.art.height).toBeGreaterThan(SCENE_BOXES.art.height);
  expect(some.type.y + some.type.height).toBeLessThan(some.text.y);
  expect(some.text.y + some.text.height).toBe(SCENE_BOXES.text.y + SCENE_BOXES.text.height);
  expect(isShortText({ rules: "Vol", flavor: "" })).toBe(true);
  expect(isShortText({ rules: "Vol\nCélérité\nInitiative", flavor: "" })).toBe(false);
});

test("80 : un planeswalker laisse une marge à ses coûts, sauf en colonne", () => {
  const walker = { layout: "framed", stats: "4", rules: "Vol\n+1 : Piochez." } as const;
  expect(isWalker(walker)).toBe(true);
  const { text, art, stats } = sceneBoxes(walker);
  expect(text.x).toBeGreaterThan(art.x);
  expect(text.x + text.width).toBe(art.x + art.width);
  expect(stats.y + stats.height).toBeLessThan(SCENE_BOXES.credits.y + 40);
  expect(isWalker({ ...walker, layout: "column" })).toBe(false);
  expect(isWalker({ ...walker, rules: "Gagne +1 : non." })).toBe(false);
  expect(isWalker({ ...walker, stats: "2/2" })).toBe(false);
});

test("81 : un terrain prend les couleurs qu'il produit", () => {
  const colors = (rules: string, typeText = "Terrain") =>
    landColors({ color: "land", rules, typeText });
  expect(colors("{T} : Ajoutez {G} ou {U}.")).toEqual(["green", "blue"]);
  expect(colors("", "Terrain de base — forêt")).toEqual(["green", "green"]);
  expect(colors("", "Terrain — île et marais")).toEqual(["blue", "black"]);
  expect(colors("{T} : Ajoutez {C}.")).toBeNull();
  expect(colors("{T}: Add one mana of any color.")).toEqual(["gold", "gold"]);
  expect(colors("{T} : Ajoutez {R}, {G} ou {W}.")).toEqual(["gold", "gold"]);
  expect(landColors({ color: "green", rules: "{G}", typeText: "" })).toBeNull();
});

test("69 : seul un texte long demande ce cadre", () => {
  const short = "Vol\nQuand cette créature arrive, piochez une carte.";
  expect(isLongText({ rules: short, flavor: "Une phrase." })).toBe(false);
  expect(isLongText({ rules: `${short}\n${"mot ".repeat(130)}`, flavor: "" })).toBe(true);
});

test("69 : guillemets et deux-points restent avec leur mot", () => {
  expect(plain("* Un *choix*")).toEqual([["•", "Un", "choix"]]);
  const [words] = readCardText("« Vol » et {T} : Ajoutez {C}. » Fin !");
  expect(
    words?.map((word) =>
      word
        .map(({ text }) => text)
        .join("")
        .replaceAll("\u00a0", "_"),
    ),
  ).toEqual(["«_Vol_»", "et", "{T}_:", "Ajoutez", "{C}._»", "Fin_!"]);
});
