import { KEYWORDS, SUBTYPES } from "./french-words.ts";

type Gender = "m" | "f";
/** Le premier présent est le nom, les autres suivent un trait d'union : « Créature-artefact ». */
const TYPES: [string, string, Gender][] = [
  ["Creature", "Créature", "f"],
  ["Planeswalker", "Planeswalker", "m"],
  ["Land", "Terrain", "m"],
  ["Artifact", "Artefact", "m"],
  ["Enchantment", "Enchantement", "m"],
  ["Battle", "Bataille", "f"],
  ["Instant", "Éphémère", "m"],
  ["Sorcery", "Rituel", "m"],
];
const ADJECTIVES: Record<string, Record<Gender, string>> = {
  Snow: { m: "neigeux", f: "neigeuse" },
  Kindred: { m: "de clan", f: "de clan" },
  Tribal: { m: "tribal", f: "tribale" },
  World: { m: "du monde", f: "du monde" },
  Basic: { m: "de base", f: "de base" },
  Legendary: { m: "légendaire", f: "légendaire" },
};

/** Les terrains d'Urza sont les seuls sous-types de deux mots qui changent d'ordre. */
const URZA: [RegExp, string][] = [
  [/Urza.s Mine/, "mine d'Urza"],
  [/Urza.s Power-Plant/, "centrale énergétique d'Urza"],
  [/Urza.s Tower/, "tour d'Urza"],
];

/** Une carte française imprimée porte « : », même quand Scryfall écrit « — ». */
export const printedFrenchTypeLine = (line: string) => line.replace(/\s+[—–]\s+/, " : ");

/**
 * « Legendary Creature — Human Ninja » devient « Créature légendaire : humain et ninja »,
 * et « Token Creature — Angel », « Créature-jeton : ange », comme sur les vraies cartes.
 */
export function frenchTypeLine(line: string): string {
  const [left = "", right = ""] = line.split(/\s+[—–-]\s+/);
  const wanted = left.trim().split(/\s+/);
  const found = TYPES.filter(([type]) => wanted.includes(type));
  const [main, ...others] = found;
  const known = new Set([...found.map(([type]) => type), ...Object.keys(ADJECTIVES), "Token"]);
  // Un type que le lexique ne connaît pas : la ligne reste comme elle est.
  if (!main || wanted.some((word) => !known.has(word))) return line;
  const names = [main[1], ...others.map(([, name]) => name.toLowerCase())];
  const noun = [...names, ...(wanted.includes("Token") ? ["jeton"] : [])].join("-");
  const adjectives = Object.keys(ADJECTIVES)
    .filter((word) => wanted.includes(word))
    .map((word) => ` ${ADJECTIVES[word]?.[main[2]]}`);
  const urza = URZA.find(([pattern]) => pattern.test(right))?.[1];
  const subtypes = urza
    ? [urza]
    : right
        .replace("Time Lord", "Time_Lord")
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => SUBTYPES.get(word) ?? word.replace("Time_Lord", "time lord"));
  return `${noun}${adjectives.join("")}${subtypes.length ? ` : ${subtypes.join(" et ")}` : ""}`;
}

/** Ce qui suit le nom d'une capacité : « 2 », « {1}{W} ». */
const PARAMETER = /\s*(?:\d+|(?:\{[^{}]+\})+)$/;

/** « Flying, ward {2} » devient « Vol, parade {2} ». `null` : ce n'est pas une suite de capacités. */
export function frenchKeywords(line: string): string | null {
  const found = line.split(/[,;] /).map((each) => {
    const parameter = PARAMETER.exec(each)?.[0] ?? "";
    const name = each.slice(0, each.length - parameter.length).trim();
    const french = KEYWORDS.get(name.toLowerCase());
    return french && `${french}${parameter && ` ${parameter.trim()}`}`;
  });
  if (!found.every(Boolean)) return null;
  const text = found.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Le texte des jetons les plus joués, comme sur les vrais. */
const TOKEN_LINES: Record<string, string> = {
  "{T}, Sacrifice: Add one mana of any color.":
    "{T}, sacrifiez ce jeton : Ajoutez un mana de la couleur de votre choix.",
  "{2}, Sacrifice: Draw a card.": "{2}, sacrifiez ce jeton : Piochez une carte.",
  "{2}, {T}, Sacrifice: You gain 3 life.":
    "{2}, {T}, sacrifiez ce jeton : Vous gagnez 3 points de vie.",
  "{1}, {T}, Discard a card, Sacrifice: Draw a card.":
    "{1}, {T}, défaussez-vous d'une carte, sacrifiez ce jeton : Piochez une carte.",
};
/**
 * Un jeton qui porte le nom de son sous-type et un texte connu se traduit sans aucun service.
 * `null` : il en faut un.
 */
export function frenchToken({
  name,
  typeText,
  rules,
  flavor,
}: {
  name: string;
  typeText: string;
  rules: string;
  flavor: string;
}): { name: string; typeText: string; rules: string } | null {
  const own = SUBTYPES.get(name);
  const type = frenchTypeLine(typeText);
  if (!own || flavor.trim() || !/\btoken\b/i.test(typeText) || type === typeText) return null;
  const lines = rules
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const plain = line.trim().replace(/\bSacrifice (?:this \w+|\p{Lu}\w+)(?=:)/u, "Sacrifice");
      return frenchKeywords(plain) ?? TOKEN_LINES[plain] ?? null;
    });
  if (lines.includes(null)) return null;
  return {
    name: own.charAt(0).toUpperCase() + own.slice(1),
    typeText: type,
    rules: lines.join("\n"),
  };
}

const FEMININE: Record<string, string> = {
  blanc: "blanche",
  bleu: "bleue",
  noir: "noire",
  rouge: "rouge",
  vert: "verte",
  incolore: "incolore",
};
const COLOR = "(?:blanc|bleu|noir|rouge|vert|incolore)(?:he)?e?s?";
const COLORS = `${COLOR}(?: et ${COLOR})*`;
const feminine = (colors: string) =>
  colors
    .split(" et ")
    .map((word) => Object.entries(FEMININE).find(([root]) => word.startsWith(root))?.[1] ?? word)
    .join(" et ");
/** Un mot entier, accents compris, et sa majuscule s'il en a une. */
const word = (pattern: string) => new RegExp(`(?<!\\p{L})${pattern}(?!\\p{L})`, "giu");
const withCase = (model: string, text: string) =>
  /^\p{Lu}/u.test(model) ? text.charAt(0).toUpperCase() + text.slice(1) : text;

/** Ce qu'un traducteur écrit, et ce que les cartes françaises écrivent. */
const USAGE: [RegExp, string][] = (
  [
    ["détapote([rz]?)", "dégage$1"],
    ["tapote([rz]?)", "engage$1"],
    ["(?:compteur|jeton)(s?) de charge", "marqueur$1 « charge »"],
    ["compteur(s?) de (?:la )?(\\p{L}+)", "marqueur$1 « $2 »"],
    ["compteur(s?)", "marqueur$1"],
    ["(?:placez|placer)(?= (?:un|une|deux|trois|quatre|X|autant de|ce|le) marqueur)", "mettez"],
    ["contrez", "contrecarrez"],
    ["(?:à )?chaque fois(?= qu)", "à chaque fois"],
    ["lorsque", "quand"],
    ["(?:entre en jeu|entre sur le champ de bataille)", "arrive sur le champ de bataille"],
    ["dégâts", "blessures"],
    ["obtient(?= [+-])", "gagne"],
    ["obtiennent(?= [+-])", "gagnent"],
    [
      "gagnent(?= (?:le |la |l'|les )(?:vol|célérité|vigilance|piétinement|initiative|portée|menace|contact))",
      "acquièrent",
    ],
    ["(sorts?|cartes?) (?:d'instant(?:ané)?s?|instantanée?s?)", "$1 d'éphémère"],
    ["sorcelleries?", "rituel"],
    ["élémentaires?", "élémental"],
    ["choisissez une option(?= —)", "choisissez l'un"],
    [
      "gagne(?= (?:le |la |l'|les )(?:vol|célérité|vigilance|piétinement|initiative|portée|menace|contact))",
      "acquiert",
    ],
    ["hâte", "célérité"],
    ["(?:première frappe|frappe préventive)", "initiative"],
    ["double frappe", "double initiative"],
    ["(?:toucher mortel|touche mortelle)", "contact mortel"],
    ["pile de bibliothèque", "bibliothèque"],
  ] as const
).map(([pattern, text]) => [word(pattern), text]);
/** Un ordre commence une phrase, ou suit le coût d'une capacité. */
const ORDERS: Record<string, string> = {
  Ajouter: "Ajoutez",
  Chercher: "Cherchez",
  Contrer: "Contrecarrez",
  Créer: "Créez",
  Dégager: "Dégagez",
  Détruire: "Détruisez",
  Engager: "Engagez",
  Exiler: "Exilez",
  Mettre: "Mettez",
  Piocher: "Piochez",
  Renvoyer: "Renvoyez",
  Sacrifier: "Sacrifiez",
};
const ORDER = new RegExp(`(^|[.:•] )(${Object.keys(ORDERS).join("|")})(?= )`, "gi");
const TOKEN_LATE = new RegExp(
  `(jetons? de créature) (?:artefact )?((?:\\p{Lu}[\\p{L}-]*(?: et )?)+) (?:(\\d+\\/\\d+) (${COLORS})|(${COLORS}) (\\d+\\/\\d+))(?!\\p{L})`,
  "gu",
);

/** « Détruisez l'artefact ciblé » : les cartes écrivent « un artefact ciblé ». */
const TARGET = /(\p{L}+ez) (?:la |le |l')([^.,;:]{3,30}? ciblé(e?))(?![\p{L}])/gu;
/** Un sous-type prend une majuscule dans « jeton de créature 1/1 rouge Gobelin », nulle part ailleurs. */
const COMMON = new Set([...SUBTYPES.values()].filter((name) => name === name.toLowerCase()));
const CAPITAL = new RegExp(
  `(?<!^|[.!?:•—(] ?)(?<!${COLOR} (?:\\p{Lu}[\\p{L}-]* et )*)(?<!\\p{L})\\p{Lu}[\\p{L}-]+`,
  "gu",
);

const VALUE_OF: Record<string, string> = {
  le: "la",
  Le: "La",
  un: "une",
  son: "sa",
  Son: "Sa",
  leur: "leur",
  du: "de la",
  au: "à la",
};

/** Ramène une traduction au vocabulaire des cartes françaises. */
export function frenchUsage(text: string, english = ""): string {
  let result = text.replace(/lorsqu'/gi, (each) => withCase(each, "quand "));
  // Le même mot français sert aux deux pour un traducteur.
  if (/mana value/i.test(english) && !/mana cost/i.test(english))
    result = result.replace(
      /(\p{L}+) coût (?:converti )?de mana/gu,
      (_, before: string) => `${VALUE_OF[before] ?? before} valeur de mana`,
    );
  for (const [pattern, replacement] of USAGE)
    result = result.replace(pattern, (found, ...groups) =>
      withCase(
        found,
        replacement.replace(/\$(\d)/g, (_, index) => String(groups[Number(index) - 1] ?? "")),
      ),
    );
  return result
    .replace(ORDER, (_, before: string, verb: string) => {
      const order = ORDERS[verb.charAt(0).toUpperCase() + verb.slice(1)] ?? verb;
      return `${before}${withCase(verb, order.toLowerCase())}`;
    })
    .replace(
      TOKEN_LATE,
      (_, noun, type, size, color, colorFirst, sizeLast) =>
        `${noun} ${size ?? sizeLast} ${feminine(color ?? colorFirst)} ${type}`,
    )
    .replace(CAPITAL, (name) => (COMMON.has(name.toLowerCase()) ? name.toLowerCase() : name))
    .replace(
      TARGET,
      (_, verb, target, isFeminine) => `${verb} ${isFeminine ? "une" : "un"} ${target}`,
    )
    .replace(/ {2,}/g, " ");
}
