import * as v from "valibot";
import { CARD_IMAGE_ORIGIN, type Card } from "../domain/card.ts";
import { isCreation } from "../domain/creation.ts";
import { faceOrigin } from "../domain/faces.ts";
import { frenchToken, frenchTypeLine, printedFrenchTypeLine } from "../domain/french.ts";
import {
  ERAS,
  type Era,
  frameColor,
  RARITIES,
  type Rarity,
  type Scene,
  type SideMark,
  sceneBoxes,
} from "../domain/scene.ts";
import { imageSource } from "../domain/source.ts";
import { createClient, type LookupOptions } from "./scryfall.ts";
import { wholeArt } from "./whole-art.ts";

const API = "https://api.scryfall.com/cards";

const Text = v.optional(v.nullable(v.string()));
const Face = v.object({
  name: Text,
  printed_name: Text,
  mana_cost: Text,
  type_line: Text,
  printed_type_line: Text,
  oracle_text: Text,
  printed_text: Text,
  flavor_text: Text,
  power: Text,
  toughness: Text,
  loyalty: Text,
  defense: Text,
  artist: Text,
  colors: v.optional(v.nullable(v.array(v.string()))),
  color_indicator: v.optional(v.nullable(v.array(v.string()))),
  image_uris: v.optional(
    v.object({
      art_crop: v.pipe(v.string(), v.startsWith(CARD_IMAGE_ORIGIN)),
      png: v.optional(v.pipe(v.string(), v.startsWith(CARD_IMAGE_ORIGIN))),
    }),
  ),
});
/** Le bandeau du second nom, sous le nom. */
const SECOND_NAME = { x: 165, y: 214, width: 1170, height: 96 };
/** Depuis Magic 2020, l'illustration d'un jeton passe sous ses bandeaux. */
const WIDE_TOKENS = "2019-07";
type Face = v.InferOutput<typeof Face>;
const Raw = v.object({
  ...Face.entries,
  layout: Text,
  lang: v.string(),
  /** Scryfall connaît aussi « special » et « bonus » : elles prennent l'or des rares. */
  rarity: v.optional(v.fallback(v.picklist(RARITIES), "rare"), "common"),
  set: Text,
  illustration_id: Text,
  collector_number: Text,
  image_status: Text,
  frame: v.optional(v.fallback(v.picklist(ERAS), "2015")),
  border_color: Text,
  released_at: Text,
  flavor_name: Text,
  promo_types: v.optional(v.nullable(v.array(v.string()))),
  full_art: v.optional(v.boolean()),
  frame_effects: v.optional(v.array(v.string())),
  security_stamp: Text,
  card_faces: v.optional(v.array(Face)),
});

/** `withoutArt` : les textes seuls, sans attendre l'illustration. */
export type DetailsOptions = LookupOptions & {
  isEnglish?: boolean;
  withoutArt?: boolean;
  /** Aucun texte français n'est imprimé : une traduction avance, de 0 à 1. */
  onTranslate?: (progress: number) => void;
};

/** Ce qui est imprimé sur une face, pour la redessiner. */
export type CardDetails = {
  /** Le nom écrit en grand, quand la carte en porte un autre que le sien. */
  title?: string | undefined;
  name: string;
  cost: string;
  typeText: string;
  rules: string;
  flavor: string;
  stats: string;
  artist: string;
  /** Une face sans coût garde sa couleur : le verso d'une carte bleue reste bleu. */
  color: Scene["color"];
  /** L'illustration seule, sans le cadre. */
  art: Blob | null;
  rarity: Rarity;
  /** Le cadre de ce tirage, son édition et son bord. Absent : Scryfall ne le dit pas. */
  look: {
    era: Era;
    set: string | null;
    isWhite: boolean;
    isFull: boolean;
    isBorderless: boolean;
    /** L'illustration touche les deux côtés, le reste du cadre demeure. */
    isExtended: boolean;
    isInverted: boolean;
    hasStamp: boolean;
  } | null;
  /** La place de cette face sur une carte double face, et ce qu'elle rappelle de l'autre. */
  side: {
    mark: SideMark;
    otherFace: string;
    /** Depuis 2015, la plupart des versos n'ont ni symbole d'extension, ni pastille brillante. */
    hasSymbol: boolean;
    hasStamp: boolean;
  } | null;
  /** Les lettres de la pastille de couleur, devant le type. */
  colorDot: string;
  isLegendary: boolean;
  /** Saga, classe, enquête : l'illustration est haute, le texte à côté. */
  isTall: boolean;
  /** Faux : aucun texte français imprimé n'existe, le texte est anglais. */
  isFrench: boolean;
  /** Le texte français est une traduction proposée, pas celui d'une carte imprimée. */
  isProposed: boolean;
};

const parseCard = (raw: unknown) => {
  const parsed = v.safeParse(Raw, raw);
  return parsed.success ? parsed.output : null;
};
type Raw = v.InferOutput<typeof Raw>;
/** La face demandée, complétée par ce qui n'est écrit que sur la carte entière. */
const faceOf = (raw: Raw, index: number): Face => {
  const face = raw.card_faces?.[index];
  return face
    ? { ...face, image_uris: face.image_uris ?? raw.image_uris, artist: face.artist ?? raw.artist }
    : raw;
};

/** Aventure, double carte, carte à retourner : une seule image porte les deux moitiés. */
const secondPart = (raw: Raw) => (raw.image_uris ? raw.card_faces?.[1] : undefined);

/** Scryfall laisse parfois ses repères de mise en page, et `<i>` là où nous écrivons `*`. */
const withoutMarks = (text: string) =>
  text
    .replace(/^\/\/(?:\w+\/\/)?\s*?(?:\n|$)/gm, "")
    .replace(/^\* +/gm, "• ")
    .replace(/<\/?i>/gi, "*")
    // Un tiret court entre deux espaces tient lieu de tiret long dans les textes français.
    .replace(/ [-–](?= |$)/gm, " —");
const statsOf = ({ power, toughness, loyalty, defense }: Face) =>
  power && toughness ? `${power}/${toughness}` : (loyalty ?? defense ?? "");

// Certains tirages (C13) collent les valeurs au niveau. Seul le texte Oracle permet
// de séparer « 2-32/4 » sans deviner où finit la plage de niveaux.
function separateLevels(rules: string, oracle: string) {
  if (!rules.includes("NIVEAU")) return rules;
  let result = rules;
  for (const [, range, stats] of oracle.matchAll(/^LEVEL (\d+(?:[-–]\d+|\+))\r?\n(\d+\/\d+)$/gm)) {
    if (!range || !stats) continue;
    const label = `NIVEAU ${range}`;
    const at = result.indexOf(label + stats);
    if (at < 0) continue;
    result = [
      result.slice(0, at).trimEnd(),
      label,
      stats,
      result.slice(at + label.length + stats.length).trimStart(),
    ]
      .filter(Boolean)
      .join("\n");
  }
  return result;
}

const isTranslated = ({ name, printed_name }: Face) =>
  Boolean(printed_name) && printed_name !== name;

async function readArt(
  url: string | undefined,
  { fetch: send = fetch, signal }: LookupOptions,
): Promise<Blob | null> {
  if (!url) return null;
  // Sans illustration, la carte se reprend quand même : la personne en choisit une.
  const response = await send(url, signal ? { signal } : {}).catch(() => null);
  return response?.ok ? response.blob() : null;
}

/** Le texte d'une face : ce que portent les tirages français, sinon l'anglais. */
function printedOf(face: Face, prints: Face[]) {
  // Un type qui finit par un point est une phrase : les lignes de ce tirage sont décalées.
  const french = prints.filter((each) => !each.printed_type_line?.trim().endsWith("."));
  const printed = (key: "printed_name" | "printed_type_line" | "printed_text" | "flavor_text") =>
    french.find((each) => each[key])?.[key];
  // Un nom français sur des règles en anglais ne fait pas une carte en français.
  const isFrench = Boolean(
    printed("printed_text") || (!face.oracle_text && printed("printed_name")),
  );
  return {
    // Scryfall écrit parfois le nom anglais sur un tirage français : un autre tirage a le vrai.
    name: french.find(isTranslated)?.printed_name ?? printed("printed_name") ?? face.name ?? "",
    // Un tirage français sans sa ligne de type : notre lexique l'écrit comme les vraies cartes.
    typeText:
      printedFrenchTypeLine(printed("printed_type_line") ?? "") ||
      (isFrench ? frenchTypeLine(face.type_line ?? "") : (face.type_line ?? "")),
    rules: separateLevels(
      withoutMarks(printed("printed_text") ?? face.oracle_text ?? ""),
      face.oracle_text ?? "",
    ),
    // Un tirage sans texte d'ambiance n'en emprunte pas à un autre.
    flavor: withoutMarks(
      (face.flavor_text && (isFrench ? printed("flavor_text") : face.flavor_text)) || "",
    )
      // L'auteur d'une citation suit un tiret long.
      .replace(/^[-–](?=\p{L})/gmu, "—"),
    isFrench,
  };
}

/** Ce que montrent le recto et le verso, selon la famille de la carte. */
function sideMarks({ layout, frame_effects, card_faces }: Raw): [SideMark, SideMark] | null {
  if (!card_faces?.[0]?.image_uris || card_faces.length !== 2) return null;
  if (layout === "modal_dfc") return ["modalFront", "modalBack"];
  if (layout !== "transform") return null;
  const has = (effect: string) => frame_effects?.includes(effect) ?? false;
  if (has("sunmoondfc")) return ["sun", "moon"];
  if (has("compasslanddfc")) return ["compass", "land"];
  if (has("originpwdfc")) return ["spark", "flame"];
  if (has("fandfc")) return ["fanClosed", "fanOpen"];
  return ["triangle", "back"];
}
/** « 4/4 » au recto d'une carte qui se transforme ; le type et le coût de l'autre face, au choix. */
function otherFaceText(
  face: Face,
  { typeText, rules }: { typeText: string; rules: string },
  isModal: boolean,
  isFront: boolean,
): string {
  if (!isModal) return isFront && face.power && face.toughness ? statsOf(face) : "";
  const [main = "", kind] = typeText.split(/\s+[—–:]\s+/);
  const mana = rules.split("\n").find((each) => /^\{T\}\s*:.*\{[WUBRGC]\}/.test(each));
  const type = kind ?? main;
  return `${type.charAt(0).toUpperCase()}${type.slice(1)} ${face.mana_cost || (mana ?? "")}`.trim();
}

const firstName = ({ name }: Card) => name.split(" // ")[0] ?? name;

/** Comment demander à Scryfall la carte dont vient cette face, même si son image vient d'ailleurs. */
export function scryfallIdentifier(card: Card, index: number) {
  if (imageSource(card, index) === "scryfall") return { id: faceOrigin(card, index).id };
  return card.oracleId ? { oracle_id: card.oracleId } : { name: firstName(card) };
}

/**
 * Le texte imprimé d'une carte du deck et son illustration. Le français d'abord : un tirage anglais
 * prend le texte d'un tirage français, s'il existe ; sinon une traduction est proposée, et signalée.
 * `isEnglish` : la personne a demandé le texte anglais.
 */
export async function readCardDetails(
  card: Card,
  index: number,
  { isEnglish = false, withoutArt = false, ...options }: DetailsOptions = {},
): Promise<CardDetails | null> {
  const request = createClient(options);
  const name = firstName(card);
  const collect = async (wanted: object) => {
    const { data } = await request(`${API}/collection`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifiers: [wanted] }),
    });
    return parseCard(data[0]);
  };
  /** Un visuel de Gatherer garde son édition et son numéro : la même illustration se retrouve là. */
  const samePrint = async () => {
    const { set, number } = faceOrigin(card, index);
    if (imageSource(card, index) === "scryfall" || isCreation({ set }) || !set || !number)
      return null;
    const found = await collect({ set: set.toLowerCase(), collector_number: number });
    return found?.name?.split(" // ")[0] === name ? found : null;
  };
  const shown = (await samePrint()) ?? (await collect(scryfallIdentifier(card, index)));
  if (!shown) return null;
  const face = faceOf(shown, index);
  const second = index === 0 ? secondPart(shown) : undefined;
  let prints = shown.lang === "fr" && !isEnglish ? [shown] : [];
  // Certains tirages français n'ont pas tout : un autre tirage de la même carte complète.
  const isWhole = [face, ...(second ? [second] : [])].every(
    (part) => isTranslated(part) && part.printed_type_line && part.printed_text,
  );
  if (!isEnglish && !(prints.length > 0 && isWhole) && card.oracleId) {
    const query = new URLSearchParams({
      q: `oracleid:${card.oracleId} lang:fr`,
      unique: "prints",
      order: "released",
    });
    const found = await request(`${API}/search?${query}`);
    prints = [...prints, ...found.data.map(parseCard).flatMap((raw) => raw ?? [])];
    // Le même tirage d'abord, puis la même illustration : le texte d'ambiance change avec eux.
    const nearness = (raw: Raw) =>
      raw.set === shown.set ? 0 : raw.illustration_id === shown.illustration_id ? 1 : 2;
    prints = prints.toSorted((one, other) => nearness(one) - nearness(other));
  }
  const main = printedOf(
    face,
    prints.map((raw) => faceOf(raw, index)),
  );
  const other =
    second &&
    printedOf(
      second,
      prints.flatMap((raw) => secondPart(raw) ?? []),
    );
  // Une moitié traduite ne garantit pas la langue de son aventure.
  let proposedHalf = false;
  if (!isEnglish && second && other && main.isFrench && !other.isFrench) {
    if (face.name === "Gollum, Silent Slinker" && second.name === "Meager Meal") {
      other.name = "Maigre repas";
      other.typeText = frenchTypeLine(second.type_line ?? "Sorcery — Adventure");
      other.rules =
        "Ciblez jusqu’à une créature. Mettez un marqueur +1/+1 sur elle. Un joueur ciblé gagne 2 points de vie. (Exilez ensuite cette carte. Vous pourrez lancer sa partie créature depuis l’exil plus tard.)";
      other.isFrench = true;
      proposedHalf = true;
    } else {
      const translated = await import("./translate.ts")
        .then(({ translateCardText }) =>
          translateCardText(other, {
            ...options,
            to: "fr",
            name: other.name !== second.name ? other.name : undefined,
            onProgress: options.onTranslate,
          }),
        )
        .catch(() => null);
      options.signal?.throwIfAborted();
      if (translated) {
        Object.assign(other, translated);
        proposedHalf = true;
      }
    }
  }
  const marks = sideMarks(shown);
  const behind = marks && faceOf(shown, 1 - index);
  const reminder =
    behind &&
    otherFaceText(
      behind,
      printedOf(
        behind,
        prints.map((raw) => faceOf(raw, 1 - index)),
      ),
      shown.layout === "modal_dfc",
      index === 0,
    );
  const cost = face.mana_cost ?? "";
  // Scryfall décrit mieux le dessin du tirage anglais de même numéro.
  const { set, collector_number } = shown;
  const englishPrint =
    shown.lang !== "en" && set && collector_number && !withoutArt
      ? await collect({ set, collector_number }).catch(() => null)
      : null;
  // Sur certains tirages français, la phrase d'ambiance du verso est rangée au recto.
  const hasFlavor = englishPrint && Boolean(faceOf(englishPrint, index).flavor_text);
  if (hasFlavor === false) main.flavor = "";
  else if (hasFlavor && !main.flavor)
    main.flavor = withoutMarks(faceOf(shown, 1 - index).flavor_text ?? "");
  const effects = (englishPrint ?? shown).frame_effects ?? [];
  // Le dessin courant des cartes sans bord. Les présentations à part placent leurs textes ailleurs.
  const showcase = shown.border_color === "borderless" && effects.includes("showcase");
  const isBorderless =
    showcase || (shown.border_color === "borderless" && effects.includes("inverted"));
  const isToken =
    shown.frame === "2015" &&
    /\btoken\b/i.test(face.type_line ?? "") &&
    (shown.released_at ?? "") > WIDE_TOKENS;
  const isExtended = shown.frame === "2015" && !isToken && effects.includes("extendedart");
  const details: CardDetails = {
    name: main.name || name,
    title: (englishPrint ?? shown).flavor_name ?? undefined,
    cost,
    typeText: main.typeText,
    rules: [
      // Un terrain de base n'a pas de texte imprimé, seulement un rappel anglais chez Scryfall.
      /\bbasic\b/i.test(face.type_line ?? "") ? "" : main.rules,
      ...(other && second
        ? [
            [`${other.name} ${second.mana_cost ?? ""}`.trim(), other.typeText, statsOf(second)]
              .filter(Boolean)
              .join(" — "),
            other.rules,
          ]
        : []),
    ]
      .filter(Boolean)
      .join("\n"),
    flavor: main.flavor,
    stats: statsOf(face),
    artist: face.artist ?? "",
    art: withoutArt
      ? null
      : ((await wideArt()) ?? (await readArt(await sharpImage("art_crop"), options))),
    color: cost || !face.colors?.length ? "auto" : frameColor(face.colors),
    rarity: shown.rarity,
    look: shown.frame
      ? {
          era: shown.frame,
          set: shown.set ?? null,
          isWhite: shown.border_color === "white",
          isBorderless,
          isExtended,
          isInverted: effects.includes("inverted"),
          isFull: shown.border_color === "borderless" || shown.full_art === true,
          hasStamp: Boolean(shown.security_stamp),
        }
      : null,
    side: marks && {
      mark: marks[index === 0 ? 0 : 1],
      otherFace: reminder ?? "",
      hasSymbol:
        index === 0 ||
        marks[1] === "moon" ||
        (marks[1] === "modalBack" && (shown.released_at ?? "") < "2024"),
      hasStamp: index === 0 && Boolean(shown.security_stamp),
    },
    colorDot: (face.color_indicator ?? []).join(""),
    // La couronne date de Dominaria : un tirage plus ancien n'en porte pas.
    isLegendary:
      /\blegendary\b/i.test(face.type_line ?? "") &&
      (!shown.frame || (shown.frame_effects ?? []).includes("legendary")),
    isTall: /\b(?:saga|class|case)\b/i.test(face.type_line ?? ""),
    isFrench: main.isFrench && (!other || other.isFrench),
    isProposed: proposedHalf,
  };
  if (isEnglish || main.isFrench) return details;
  const token = frenchToken({ ...details, name: face.name || name });
  if (token) return { ...details, ...token, isProposed: true };
  options.onTranslate?.(0);
  const english = face.name || name;
  // Un nom français imprimé reste celui de la carte, même si ses règles sont traduites.
  const printedName = main.name && main.name !== english ? main.name : undefined;
  // Le traducteur ne se charge que pour ces cartes-là.
  const proposed = await import("./translate.ts")
    .then(({ translateCardText }) =>
      translateCardText(
        { ...details, name: english },
        { to: "fr", ...options, name: printedName, onProgress: options.onTranslate },
      ),
    )
    .catch(() => null);
  options.signal?.throwIfAborted();
  if (!proposed) return details;
  const { source: _, ...texts } = proposed;
  return { ...details, ...texts, isProposed: true };

  /** L'illustration entière, sur l'image de la carte elle-même. */
  async function wideArt() {
    // À côté d'une colonne de texte, l'illustration est déjà entière.
    if (showcase || (/\bsaga\b/i.test(face.type_line ?? "") && face.power)) return null;
    const isBattle = /^battle\b/i.test(face.type_line ?? "");
    if (!isBorderless && !isToken && !isExtended && !isBattle) return null;
    const whole = await readArt(await sharpImage("png"), options);
    const layout = isBattle
      ? "battle"
      : isBorderless
        ? "fullArt"
        : isToken
          ? "token"
          : "extendedArt";
    const boxes = sceneBoxes({ layout, isBorderless, rules: main.rules, flavor: main.flavor });
    // Un nom de série se double du vrai nom, juste dessous.
    const second = (englishPrint ?? shown)?.flavor_name ? SECOND_NAME : null;
    return whole && wholeArt(whole, boxes, second, { layout }).catch(() => null);
  }
  /** Un scan provisoire est petit et parfois mal découpé : le même numéro en anglais le remplace. */
  async function sharpImage(kind: "art_crop" | "png") {
    const own = face.image_uris?.[kind];
    const { lang, image_status } = shown as Raw;
    if (lang === "en" || !englishPrint || !image_status) return own;
    if (image_status === "highres_scan") return own;
    const isSharper = englishPrint.image_status === "highres_scan";
    return (isSharper && faceOf(englishPrint, index).image_uris?.[kind]) || own;
  }
}
