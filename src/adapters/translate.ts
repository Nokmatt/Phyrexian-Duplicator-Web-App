import * as v from "valibot";
import { frenchKeywords, frenchTypeLine, frenchUsage } from "../domain/french.ts";

export type CardTexts = { name: string; typeText: string; rules: string; flavor: string };
export type TranslationSource = "browser" | "site";
export type TranslateOptions = {
  to: "fr";
  /** Le nom français imprimé, quand il existe : il ne se traduit pas. */
  name?: string | undefined;
  signal?: AbortSignal | undefined;
  /** De 0 à 1. */
  onProgress?: ((progress: number) => void) | undefined;
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  /** Le traducteur intégré à certains navigateurs. `null` : on fait comme s'il n'existait pas. */
  browser?: BrowserTranslator | null;
};

/** La « Translator API », absente des types du navigateur. */
export type BrowserTranslator = {
  availability: (pair: Pair) => Promise<string>;
  create: (
    options: Pair & { signal?: AbortSignal; monitor: (monitor: EventTarget) => void },
  ) => Promise<{ translate: (text: string) => Promise<string>; destroy: () => void }>;
};
type Pair = { sourceLanguage: string; targetLanguage: string };
type Translate = (text: string) => Promise<string>;

const SITE = "https://api.mymemory.translated.net/get";
/** Le maximum du service pour une demande, en octets. */
const SITE_BYTES = 500;
const SITE_DELAY_MS = 300;
const SITE_TIMEOUT_MS = 15_000;
/** Certains navigateurs annoncent ce traducteur sans jamais répondre. */
const BROWSER_TIMEOUT_MS = 1500;
/** Resté muet une fois : on ne l'attend plus de la visite. */
const silent = new WeakSet<BrowserTranslator>();

const Status = v.pipe(v.union([v.number(), v.string()]), v.transform(Number));
const Answer = v.object({
  responseStatus: Status,
  quotaFinished: v.optional(v.nullable(v.boolean())),
  responseData: v.object({ translatedText: v.pipe(v.string(), v.minLength(1)) }),
  matches: v.optional(
    v.fallback(v.array(v.object({ translation: v.string(), "created-by": v.string() })), []),
    [],
  ),
});

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const bytes = (text: string) => new TextEncoder().encode(text).length;
const ENTITIES: Record<string, string> = { amp: "&", quot: '"', "#39": "'", lt: "<", gt: ">" };
const withoutEntities = (text: string) =>
  text.replace(/&(amp|quot|#39|lt|gt);/g, (_, name: string) => ENTITIES[name] ?? "");

/** Des morceaux acceptés par le service, coupés entre deux phrases, sinon entre deux mots. */
function chunksOf(text: string): string[] {
  const chunks: string[] = [];
  const add = (parts: string[], split?: RegExp) => {
    for (const part of parts) {
      if (split && bytes(part) > SITE_BYTES) {
        add(part.split(split));
        continue;
      }
      const last = chunks.at(-1);
      if (last !== undefined && bytes(`${last} ${part}`) <= SITE_BYTES)
        chunks[chunks.length - 1] = `${last} ${part}`;
      else chunks.push(part);
    }
  };
  add(text.split(/(?<=[.!?]["”)*]*) +/), / +/);
  return chunks;
}

/** Ce qui est déjà traduit ne se redemande pas : le service compte chaque lettre. */
const known = new Map<string, string>();

function siteTranslator({
  fetch: send = fetch,
  wait = pause,
  signal,
}: TranslateOptions): Translate {
  let isFirst = true;
  const ask = async (text: string) => {
    const before = known.get(text);
    if (before !== undefined) return before;
    if (!isFirst) await wait(SITE_DELAY_MS);
    isFirst = false;
    signal?.throwIfAborted();
    const limit = AbortSignal.timeout(SITE_TIMEOUT_MS);
    const response = await send(`${SITE}?${new URLSearchParams({ q: text, langpair: "en|fr" })}`, {
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error("Traduction indisponible");
    const { responseStatus, quotaFinished, responseData, matches } = v.parse(
      Answer,
      await response.json(),
    );
    const { translatedText } = responseData;
    // Une fois la limite du jour atteinte, l'avertissement arrive à la place de la traduction.
    if (responseStatus !== 200 || quotaFinished || translatedText.startsWith("MYMEMORY WARNING"))
      throw new Error("Limite de traduction atteinte");
    // Les autres réponses viennent de contributions, parfois pour une phrase seulement voisine.
    const machine = matches.find((each) => each["created-by"] === "MT!")?.translation;
    const translated = withoutEntities(machine || translatedText);
    known.set(text, translated);
    return translated;
  };
  return async (text) => {
    const done: string[] = [];
    for (const chunk of chunksOf(text)) done.push(await ask(chunk));
    return done.join(" ");
  };
}

const PAIR: Pair = { sourceLanguage: "en", targetLanguage: "fr" };

/** `null` : ce navigateur ne sait pas traduire. */
async function browserTranslator(
  {
    signal,
    browser = (globalThis as { Translator?: BrowserTranslator }).Translator ?? null,
  }: TranslateOptions,
  onDownload: (progress: number) => void,
): Promise<{ translate: Translate; destroy: () => void } | null> {
  if (!browser || silent.has(browser)) return null;
  let hasAnswered = false;
  const state = await Promise.race([
    browser
      .availability(PAIR)
      .catch(() => "unavailable")
      .finally(() => {
        hasAnswered = true;
      }),
    pause(BROWSER_TIMEOUT_MS).then(() => {
      if (!hasAnswered) silent.add(browser);
      return "unavailable";
    }),
  ]);
  if (state === "unavailable") return null;
  return browser
    .create({
      ...PAIR,
      ...(signal ? { signal } : {}),
      monitor: (monitor) =>
        monitor.addEventListener("downloadprogress", (event) =>
          onDownload((event as ProgressEvent).loaded),
        ),
    })
    .catch(() => null);
}

const SYMBOLS = /\{[^{}]+\}/g;
const marksOf = (text: string) =>
  [...(text.match(SYMBOLS) ?? []), ...(text.match(/\*/g) ?? [])].sort().join();

/** Traduit une ligne. Un symbole ou une italique perdus : la ligne reste en anglais. */
async function translateLine(line: string, translate: Translate): Promise<string> {
  const text = line.trim();
  if (!/\p{L}{2}/u.test(text.replace(SYMBOLS, ""))) return line;
  // Espaces et apostrophes simples, comme dans le reste de l'éditeur.
  const translated = (await translate(text))
    .replace(/[\u00a0\u202f]/g, " ")
    .replace(/’/g, "'")
    .trim();
  return marksOf(translated) === marksOf(text) ? translated : text;
}

/**
 * Le texte d'une carte en français : le lexique officiel pour le type et les capacités, le
 * navigateur sinon MyMemory pour le reste. `null` : rien ni personne n'a pu traduire.
 * Seul un abandon demandé lance une erreur.
 */
export async function translateCardText(
  texts: CardTexts,
  options: TranslateOptions,
): Promise<(CardTexts & { source: TranslationSource }) | null> {
  const { signal, onProgress } = options;
  signal?.throwIfAborted();
  const english = texts.name.trim();
  const short = english.includes(",") ? (english.split(",")[0] ?? "") : "";
  // Le nom de la carte dans son propre texte n'est pas un mot à traduire à chaque fois.
  const mask = (text: string) => {
    const full = english ? text.replaceAll(english, "{CARD}") : text;
    return short.length > 2 ? full.replaceAll(short, "{SELF}") : full;
  };
  const rules = texts.rules.split("\n").map((line) => {
    const [, text = line, reminder = ""] = /^(.*?)(?: *(\*?\([^()]*\)\*?))?$/.exec(line) ?? [];
    return { text, reminder, keywords: frenchKeywords(text.trim()) };
  });
  const flavor = texts.flavor.split("\n");
  const total = 1 + 2 * rules.length + flavor.length;

  const run = async (source: TranslationSource, translate: Translate, start: number) => {
    let count = 0;
    const line = async (text: string) => {
      signal?.throwIfAborted();
      const translated = await translateLine(text, translate);
      count += 1;
      onProgress?.(start + (1 - start) * (count / total));
      return translated;
    };
    const name = options.name ?? (await line(english));
    const unmask = (text: string) =>
      text.replaceAll("{CARD}", name).replaceAll("{SELF}", name.split(",")[0] ?? name);
    const written: string[] = [];
    for (const { text, reminder, keywords } of rules) {
      const main = keywords ?? frenchUsage(await line(mask(text)), text);
      if (keywords !== null) count += 1;
      const aside = frenchUsage(await line(mask(reminder)), reminder);
      written.push(unmask([main, aside].filter(Boolean).join(" ")));
    }
    const mood: string[] = [];
    for (const text of flavor) mood.push(await line(text));
    return {
      name,
      typeText: frenchTypeLine(texts.typeText),
      rules: written.join("\n"),
      flavor: mood.join("\n"),
      source,
    };
  };

  /** Le téléchargement du traducteur, une seule fois par navigateur, compte pour moitié. */
  let start = 0;
  const local = await browserTranslator(options, (progress) => {
    start = progress / 2;
    onProgress?.(start);
  });
  try {
    if (local) return await run("browser", local.translate, start);
  } catch {
    signal?.throwIfAborted();
  } finally {
    local?.destroy();
  }
  try {
    return await run("site", siteTranslator(options), start);
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}
