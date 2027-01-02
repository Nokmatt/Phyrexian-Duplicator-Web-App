import type { CreationType } from "./creation.ts";
import { readCost } from "./mana.ts";
import {
  adventureOf,
  classLevels,
  isWalker,
  levelBands,
  SCENE_LIMITS,
  type Scene,
  sagaChapters,
} from "./scene.ts";

/** Les façons d'écrire une carte : chacune a ses propres champs, et tous forment un seul texte de règles. */
export type RuleForm = "plain" | "walker" | "saga" | "class" | "levels" | "adventure" | "land";
/** Celles qui se choisissent, pour chaque type. Un planeswalker ou un terrain n'en a qu'une. */
export const formsOf = (type: CreationType): readonly RuleForm[] =>
  type === "creatures"
    ? ["plain", "levels", "saga", "adventure"]
    : type === "enchantments"
      ? ["plain", "saga", "class"]
      : type === "planeswalkers"
        ? ["walker"]
        : type === "lands"
          ? ["land"]
          : ["plain"];

/**
 * Une capacité de loyauté, un chapitre, un niveau ou une aventure.
 * `head` : son coût, ses chapitres ou ses niveaux. `stats` : la force d'un niveau.
 */
export type RuleRow = { head: string; text: string; stats: string; name: string; kind: string };
export type RuleText = { intro: string; rows: RuleRow[]; rest: string };
type Part = Partial<RuleRow>;
const row = (part: Part): RuleRow => ({
  head: "",
  text: "",
  stats: "",
  name: "",
  kind: "",
  ...part,
});

export function formOf(
  scene: Pick<Scene, "layout" | "rules" | "stats">,
  type: CreationType,
): RuleForm {
  if (type === "planeswalkers" || isWalker(scene)) return "walker";
  if (sagaChapters(scene)) return "saga";
  if (classLevels(scene)) return "class";
  if (levelBands(scene)) return "levels";
  if (adventureOf(scene)) return "adventure";
  return type === "lands" ? "land" : "plain";
}

const MANA_LINE = /^\{T\}\s*:\s*(?:Ajoutez|Add)\b.*$/im;
const LOYALTY = /^\[?([+\-−–]?(?:\d{1,2}|X))\]?\s*:\s*(.*)$/;
const paragraphs = (rules: string) => rules.split("\n").filter((each) => each.trim() !== "");

/** Les champs d'un texte de règles. */
export function readRules(form: RuleForm, rules: string): RuleText {
  const whole = { intro: rules, rows: [], rest: "" };
  if (form === "walker")
    return {
      intro: "",
      rest: "",
      rows: paragraphs(rules).map((each) => {
        const [, head = "", text = each] = LOYALTY.exec(each.trim()) ?? [];
        return row({ head, text });
      }),
    };
  if (form === "saga") {
    const all = sagaChapters({ layout: "column", rules }) ?? [];
    const first = all.findIndex(({ numbers }) => numbers.length > 0);
    if (first < 0) return whole;
    const last = all.findLastIndex(({ numbers }) => numbers.length > 0);
    const words = (rows: typeof all) => rows.map(({ text }) => text).join("\n");
    return {
      intro: words(all.slice(0, first)),
      rows: all
        .slice(first, last + 1)
        .map(({ numbers, text }) => row({ head: numbers.join(", "), text })),
      rest: words(all.slice(last + 1)),
    };
  }
  if (form === "class") {
    const [first, ...levels] = classLevels({ layout: "column", rules }) ?? [];
    if (!first) return whole;
    return {
      intro: first.text,
      rows: levels.map(({ cost, text }) => row({ head: cost, text })),
      rest: "",
    };
  }
  if (form === "levels") {
    const [first, ...bands] = levelBands({ layout: "framed", rules }) ?? [];
    if (!first) return whole;
    return {
      intro: first.text,
      rows: bands.map(({ range, stats, text }) => row({ head: range, stats, text })),
      rest: "",
    };
  }
  if (form === "adventure") {
    const found = adventureOf({ layout: "framed", rules });
    if (!found) return whole;
    const { main, name, cost, type, text } = found;
    return { intro: main, rows: [row({ head: cost, name, kind: type, text })], rest: "" };
  }
  return whole;
}

const costText = (cost: string) => readCost(cost) ?? cost;
/** Le texte de règles que forment ces champs. */
export function writeRules(
  form: RuleForm,
  { intro, rows, rest }: RuleText,
  isEnglish: boolean,
): string {
  const colon = isEnglish ? ":" : " :";
  const level = isEnglish ? "Level" : "Niveau";
  const written = rows.flatMap(({ head, text, stats, name, kind }, index) => {
    if (form === "walker") return head.trim() ? [`${head.trim()}${colon} ${text}`] : [text];
    if (form === "saga") return [`${head} — ${text}`];
    if (form === "class") return [`${costText(head)}${colon} ${level} ${index + 2}`, text];
    if (form === "levels") return [`${level.toUpperCase()} ${head}`, stats, text];
    return [`${name} ${costText(head)} — ${kind}`, text];
  });
  return [intro, ...written, rest]
    .filter((each) => each.trim() !== "")
    .join("\n")
    .slice(0, SCENE_LIMITS.rules);
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
export const MOST_ROWS = ROMAN.length;
/** Des chapitres seuls se suivent : I, II, III. Ceux qui partagent un texte restent comme ils sont. */
export const renumbered = (form: RuleForm, rows: RuleRow[]): RuleRow[] =>
  form === "saga" && rows.every(({ head }) => ROMAN.includes(head.trim()))
    ? rows.map((each, index) => ({ ...each, head: ROMAN[index] ?? each.head }))
    : rows;
/** Une ligne de plus, avec le coût, le chapitre ou les niveaux qui suivent. */
export function addRow(form: RuleForm, rows: RuleRow[], text: string): RuleRow[] {
  const last = rows.at(-1)?.head ?? "";
  const [number = "0"] = last.match(/\d+(?=\D*$)/) ?? [];
  const head = {
    walker: "+1",
    saga: ROMAN[ROMAN.indexOf(last.split(/, ?/).at(-1) ?? "") + 1] ?? "I",
    class: `{${Number(number) + 2}}`,
    levels: `${Number(number) + 1}+`,
  }[form as string];
  const before =
    form === "levels"
      ? rows.map((each) => ({
          ...each,
          head: each.head.endsWith("+") ? each.head.slice(0, -1) : each.head,
        }))
      : rows;
  return [...before, row({ head: head ?? "", text, stats: form === "levels" ? "4/4" : "" })];
}

/** Ce qui s'écrit d'abord sur une carte neuve : la personne n'a plus qu'à le changer. */
export const SAMPLES = {
  fr: {
    text: "Piochez une carte.",
    saga: "(Au moment où cette saga arrive et après votre étape de pioche, ajoutez un marqueur « sapience ». Sacrifiez après III.)",
    class:
      "(Acquérez le prochain niveau lorsque vous pourriez lancer un rituel pour ajouter sa capacité.)",
    levels:
      "Montée de niveau {2} ({2} : Mettez un marqueur « niveau » sur cette créature. Ne montez de niveau que lorsque vous pourriez lancer un rituel.)",
    name: "Nom de l'aventure",
    kind: "Éphémère : aventure",
    types: {
      saga: "Enchantement : saga",
      creatureSaga: "Créature-enchantement : saga",
      class: "Enchantement : classe",
      battle: "Bataille : siège",
    },
  },
  en: {
    text: "Draw a card.",
    saga: "(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)",
    class: "(Gain the next level as a sorcery to add its ability.)",
    levels: "Level up {2} ({2}: Put a level counter on this creature. Level up only as a sorcery.)",
    name: "Name of the adventure",
    kind: "Instant — Adventure",
    types: {
      saga: "Enchantment — Saga",
      creatureSaga: "Enchantment Creature — Saga",
      class: "Enchantment — Class",
      battle: "Battle — Siege",
    },
  },
} as const;

/** La ligne de type écrite par la personne. Celle d'un exemple s'en va avec lui. */
const ownType = ({ typeText }: Pick<Scene, "typeText">) =>
  Object.values(SAMPLES).some(({ types }) => Object.values<string>(types).includes(typeText))
    ? ""
    : typeText;

/** La même carte écrite autrement. Ses textes restent ; une carte vide reçoit un exemple. */
export function asForm(
  scene: Scene,
  from: RuleForm,
  to: RuleForm,
  type: CreationType,
  isEnglish: boolean,
): Scene {
  const sample = SAMPLES[isEnglish ? "en" : "fr"];
  const now = readRules(from, scene.rules);
  // Les exemples et les rappels de l'ancien modèle s'en vont avec lui ; le reste est à la personne.
  const samples = Object.values(SAMPLES).flatMap(({ text, levels }): string[] => [text, levels]);
  const texts = [now.intro, ...now.rows.map(({ text }) => text), now.rest]
    .flatMap(paragraphs)
    .filter(
      (each) =>
        from === "plain" ||
        !(each.startsWith("(") || samples.includes(each) || MANA_LINE.test(each)),
    );
  const fill = (heads: string[], own: readonly string[] = texts, parts: Part = {}) =>
    Array.from({ length: Math.min(MOST_ROWS, Math.max(heads.length, own.length)) }, (_, index) =>
      row({
        head: heads[index] ?? heads.at(-1) ?? "",
        text: own[index] ?? sample.text,
        ...parts,
      }),
    );
  const isTall = to === "saga" || to === "class";
  const layout: Scene["layout"] = isTall
    ? "column"
    : scene.layout === "column"
      ? "framed"
      : scene.layout;
  const isCreature = type === "creatures";
  const stats =
    to === "walker"
      ? scene.stats.replace(/\/.*/, "") || "4"
      : isCreature
        ? scene.stats || "2/2"
        : scene.stats;
  const typed =
    to === "saga"
      ? sample.types[isCreature ? "creatureSaga" : "saga"]
      : to === "class"
        ? sample.types.class
        : "";
  const next = { ...scene, layout, stats, typeText: ownType(scene) || typed };
  const write = (rules: RuleText) => ({ ...next, rules: writeRules(to, rules, isEnglish) });
  switch (to) {
    case "walker":
      return write({ intro: "", rows: fill(["+1", "−2", "−7"]), rest: "" });
    case "saga":
      return write({
        intro: sample.saga,
        rows: renumbered("saga", fill(ROMAN.slice(0, 3))).map((each, index) => ({
          ...each,
          head: ROMAN[index] ?? "I",
        })),
        rest: "",
      });
    case "class": {
      const [first = sample.text, ...others] = texts;
      return write({
        intro: `${sample.class}\n${first}`,
        rows: fill(["{2}", "{4}"], others),
        rest: "",
      });
    }
    case "levels": {
      const rows = [
        row({ head: "1-3", stats: "3/3" }),
        row({ head: "4+", stats: "5/5", text: texts.join("\n") || sample.text }),
      ];
      return write({ intro: sample.levels, rows, rest: "" });
    }
    case "adventure": {
      const own = row({
        head: "{1}{R}",
        name: sample.name,
        kind: sample.kind,
        text: sample.text,
      });
      return write({ intro: texts.join("\n"), rows: [own], rest: "" });
    }
    default:
      return { ...next, rules: texts.join("\n") };
  }
}

/** La carte change de type : sa présentation, sa force et ses champs suivent. */
export function asType(
  scene: Scene,
  from: CreationType,
  to: CreationType,
  isEnglish: boolean,
): Scene {
  if (from === to) return scene;
  const own = { battles: "battle", tokens: "token" } as const;
  const before = own[from as keyof typeof own];
  const layout = own[to as keyof typeof own] ?? (scene.layout === before ? "framed" : scene.layout);
  const form = formOf(scene, from);
  const wanted = formsOf(to);
  const next: Scene = {
    ...scene,
    layout,
    typeText: ownType(scene),
    ...(to === "lands" && scene.color === "auto" && { color: "land" as const }),
    ...(from === "lands" && scene.color === "land" && { color: "auto" as const }),
    ...(to === "battles" && { stats: scene.stats.replace(/\/.*/, "") || "4" }),
  };
  const target = wanted.includes(form) ? form : (wanted[0] ?? "plain");
  const isWithoutStats = ["lands", "enchantments", "instants", "sorceries"].includes(to);
  if (isWithoutStats) next.stats = "";
  // Une force seule ne veut rien dire pour une créature, et inversement.
  const isCreature = to === "creatures" || to === "tokens";
  if (isCreature && next.stats && !next.stats.includes("/")) next.stats = "";
  if (!isCreature && to !== "battles" && to !== "planeswalkers" && !next.stats.includes("/"))
    next.stats = "";
  if (to === "battles") {
    const { rules } = asForm(next, form, "plain", to, isEnglish);
    const typeText = next.typeText || SAMPLES[isEnglish ? "en" : "fr"].types.battle;
    return { ...next, rules, typeText };
  }
  if (target === form && to !== "planeswalkers") return next;
  if (target === "walker" && /^\[?[+\-−–]?(?:\d{1,2}|X)\]?\s*:/m.test(next.rules))
    return { ...next, stats: next.stats.replace(/\/.*/, "") || "4" };
  return asForm(next, form, target, to, isEnglish);
}

export const MANA = ["W", "U", "B", "R", "G", "C"] as const;
export type Mana = (typeof MANA)[number];
const ANY = /any colou?r|(?:la|n['’]importe quelle) couleur/i;
/** Le mana que produit un terrain, lu dans sa ligne « {T} : Ajoutez … ». */
export function readMana(rules: string): { colors: Mana[]; isAny: boolean } {
  const [line = ""] = MANA_LINE.exec(rules) ?? [];
  const colors = [...line.slice(4).matchAll(/\{([WUBRGC])\}/g)].map(([, color]) => color as Mana);
  return { colors: [...new Set(colors)], isAny: ANY.test(line) };
}
export function writeMana(
  rules: string,
  { colors, isAny }: { colors: readonly Mana[]; isAny: boolean },
  isEnglish: boolean,
): string {
  const symbols = colors.map((each) => `{${each}}`);
  const list = [symbols.slice(0, -1).join(", "), symbols.at(-1)]
    .filter(Boolean)
    .join(isEnglish ? " or " : " ou ");
  const any = isEnglish ? "one mana of any color" : "un mana de la couleur de votre choix";
  const made = isAny ? any : list;
  const line = made && (isEnglish ? `{T}: Add ${made}.` : `{T} : Ajoutez ${made}.`);
  const next = MANA_LINE.test(rules)
    ? rules.replace(MANA_LINE, () => line)
    : [line, rules].join("\n");
  return paragraphs(next).join("\n").slice(0, SCENE_LIMITS.rules);
}
