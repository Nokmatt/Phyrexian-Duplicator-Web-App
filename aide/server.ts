import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import type { GathererPrinting } from "./gatherer.ts";
import { readPrintings, readTotalPages } from "./gatherer.ts";
import { type PythonApp, readMoxfieldDeck } from "./moxfield.ts";

export type AideOptions = {
  dist: string;
  /** Nom public du site quand il est en ligne. Absent : l'aide ne répond qu'à ce PC. */
  publicHost?: string | undefined;
  /** Présente sur ce PC, elle lit les decks Moxfield. Jamais utilisée quand le site est en ligne. */
  pythonApp?: PythonApp | undefined;
  /** Donnée par Moxfield, jamais écrite dans le dépôt : elle ne part que vers Moxfield. */
  moxfieldKey?: string | undefined;
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
};

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const MIN_INTERVAL_MS = 250;
const MAX_ATTEMPTS = 3;
const MAX_RETRY_AFTER_MS = 60_000;
const TIMEOUT_MS = 90_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** Un deck de 100 cartes demande plus de 200 pages. */
const CACHE_MAX = 3000;
const PAGE_PATTERN = /^[1-9][0-9]{0,2}$/;
const SLUG_PATTERN = /^[a-z0-9-]{1,200}$/;
/** Les seules images relues, avec leur adresse exacte. */
const IMAGES = [
  {
    pattern: /^\/aide\/gatherer\/image\/(medium\/[0-9a-fA-F]{64}\.png)$/,
    origin: "https://gatherer-static.wizards.com/Cards/",
  },
  {
    pattern:
      /^\/aide\/wizards\/image\/(\d{4}\/[a-z0-9]+\/(?:[A-Za-z0-9]{8,24}\/)?(?:fr|en)_[0-9a-f]{10}\.png)$/,
    origin: "https://media.wizards.com/",
  },
];

/** Les seuls decks lus, par leur numéro : jamais une adresse reçue du navigateur. */
const DECKS = [
  {
    pattern: /^\/aide\/deck\/archidekt\/(\d{1,12})$/,
    url: (id: string) => `https://archidekt.com/api/decks/${id}/`,
  },
  {
    pattern: /^\/aide\/deck\/moxfield\/([A-Za-z0-9_-]{6,40})$/,
    url: (id: string) => `https://api2.moxfield.com/v3/decks/all/${id}`,
  },
];
const DECK_TIMEOUT_MS = 20_000;
/** Avec une clé, une demande par seconde au plus. */
const MOXFIELD_INTERVAL_MS = 1000;
/** « Nom: valeur » est un en-tête à part. Sinon, la clé est le nom que Moxfield a donné au site. */
function keyHeaders(key: string | undefined): Record<string, string> {
  const value = key?.trim();
  if (!value) return {};
  const [, name, rest] = /^([A-Za-z][A-Za-z0-9-]*): +(.+)$/.exec(value) ?? [];
  return name && rest ? { [name]: rest } : { "User-Agent": value };
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

const NAME_MAX = 200;

/** Le même nom, sans tenir compte de la casse, des accents ni de la forme de l'apostrophe. */
function sameName(a: string, b: string): boolean {
  const fold = (name: string) =>
    name
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replaceAll("’", "'")
      .toLowerCase()
      .trim();
  return fold(a) === fold(b);
}

/** Gatherer ne connaît pas cette adresse : ce n'est pas une panne. */
class UnknownCard extends Error {}

type Answer = { status: number; body: Buffer };

function sendJson(res: import("node:http").ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function hostAllowed(host: string | undefined, publicHost: string | undefined): boolean {
  if (host === undefined || host === "") return false;
  const hostname = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.split(":")[0];
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === publicHost;
}

/** Délai demandé par `Retry-After`, plafonné à 60 s ; null si absent ou illisible. */
function retryAfterMs(response: Response, now: () => number): number | null {
  const raw = response.headers.get("retry-after");
  if (raw === null) return null;
  const seconds = Number(raw);
  if (Number.isInteger(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
  }
  const date = Date.parse(raw);
  if (Number.isNaN(date)) return null;
  return Math.min(Math.max(0, date - now()), MAX_RETRY_AFTER_MS);
}

export function createAide(options: AideOptions): import("node:http").Server {
  const distRoot = resolve(options.dist);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? (() => Date.now());

  // Une seule requête Gatherer à la fois : chaque appel enchaîne sur le précédent.
  let chain: Promise<unknown> = Promise.resolve();
  let lastDeparture = Number.NEGATIVE_INFINITY;

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = chain.then(task, task);
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /** Le contenu est lu avant de rendre la main : la requête suivante attend la fin de celle-ci. */
  async function gathererFetch(url: string, accept: string): Promise<Answer> {
    return enqueue(async () => {
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        const spacing = MIN_INTERVAL_MS - (now() - lastDeparture);
        if (spacing > 0) await wait(spacing);
        lastDeparture = now();
        try {
          const response = await fetchImpl(url, {
            headers: {
              "User-Agent": "PhyrexianFoundry/1.0",
              Accept: accept,
            },
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          const body = Buffer.from(await response.arrayBuffer());
          if (!RETRYABLE.has(response.status)) return { status: response.status, body };
          if (attempt === MAX_ATTEMPTS - 1) break;
          const retryAfter = retryAfterMs(response, now);
          if (retryAfter !== null && retryAfter > 0) await wait(retryAfter);
        } catch {
          // Réseau coupé ou délai dépassé : nouvel essai, sinon panne signalée.
        }
      }
      throw new Error("Gatherer indisponible");
    });
  }

  /** Une page de résultats : l'unité lue chez Gatherer, et gardée. */
  type Page = { printings: GathererPrinting[]; pages: number };
  const cache = new Map<string, Page & { expiresAt: number }>();

  function cacheGet(key: string): Page | null {
    const entry = cache.get(key);
    if (entry === undefined) return null;
    if (now() >= entry.expiresAt) {
      cache.delete(key);
      return null;
    }
    // Récence : la lecture repasse l'entrée en fin de file.
    cache.delete(key);
    cache.set(key, entry);
    return entry;
  }

  function cachePut(key: string, page: Page): void {
    if (page.printings.length === 0) return;
    cache.delete(key);
    while (cache.size >= CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    cache.set(key, { ...page, expiresAt: now() + CACHE_TTL_MS });
  }

  /** Un nom à accents n'a pas de page d'éditions, mais la recherche en rend une, en anglais. */
  async function searchByName(name: string): Promise<GathererPrinting[]> {
    const query = new URLSearchParams({ searchTerm: name, cardPrints: "true" });
    const answer = await gathererFetch(`https://gatherer.wizards.com/search?${query}`, "text/html");
    if (answer.status !== 200) throw new Error("Gatherer indisponible");
    return readPrintings(answer.body.toString("utf8")).filter(
      (printing) => printing.lang === "en" && sameName(printing.oracleName, name),
    );
  }

  async function editionsPage(
    slug: string,
    lang: "fr" | "en",
    page: number,
    name: string | null,
  ): Promise<Page> {
    const key = `${slug}|${lang}|${page}`;
    const cached = cacheGet(key);
    if (cached !== null) return cached;
    const locale = lang === "fr" ? "fr-fr" : "en-us";
    const answer = await gathererFetch(
      `https://gatherer.wizards.com/prints/${slug}/${locale}?page=${page}`,
      "text/html",
    );
    if (answer.status === 404) {
      const printings =
        name !== null && lang === "en" && page === 1 ? await searchByName(name) : [];
      if (printings.length === 0) throw new UnknownCard();
      const result = { printings, pages: 1 };
      cachePut(key, result);
      return result;
    }
    if (answer.status !== 200) throw new Error("Gatherer indisponible");
    const html = answer.body.toString("utf8");
    const result = { printings: readPrintings(html), pages: readTotalPages(html) };
    cachePut(key, result);
    return result;
  }

  async function editions(
    slug: string,
    lang: "fr" | "en",
    name: string | null,
  ): Promise<GathererPrinting[]> {
    const first = await editionsPage(slug, lang, 1, name);
    const found = new Map(first.printings.map((printing) => [printing.id, printing]));
    for (let page = 2; page <= first.pages; page += 1) {
      const next = await editionsPage(slug, lang, page, name);
      for (const printing of next.printings) {
        if (!found.has(printing.id)) found.set(printing.id, printing);
      }
    }
    return [...found.values()];
  }

  /** Un seul essai : si le site refuse la lecture, ce refus est transmis, jamais contourné. */
  async function fetchDeck(
    url: string,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetchImpl(url, {
      headers: { "User-Agent": "PhyrexianFoundry/1.0", Accept: "application/json", ...headers },
      redirect: "error",
      signal: AbortSignal.timeout(DECK_TIMEOUT_MS),
    });
    const { status } = response;
    return { status, body: status === 200 ? await response.json() : null };
  }

  let moxfieldTurn: Promise<unknown> = Promise.resolve();
  let lastMoxfield = Number.NEGATIVE_INFINITY;
  /** Les demandes à Moxfield partent l'une après l'autre. */
  function fetchMoxfield(url: string): Promise<{ status: number; body: unknown }> {
    const turn = moxfieldTurn.then(async () => {
      const spacing = MOXFIELD_INTERVAL_MS - (now() - lastMoxfield);
      if (spacing > 0) await wait(spacing);
      lastMoxfield = now();
      return fetchDeck(url, keyHeaders(options.moxfieldKey));
    });
    moxfieldTurn = turn.catch(() => undefined);
    return turn;
  }

  async function sendDeck(
    res: import("node:http").ServerResponse,
    read: () => Promise<{ status: number; body: unknown }>,
  ): Promise<void> {
    try {
      const { status, body } = await read();
      if (status === 404) return sendJson(res, 404, { erreur: "deck" });
      if ([401, 403, 429].includes(status)) return sendJson(res, 403, { erreur: "refus" });
      if (status !== 200) throw new Error("Site indisponible");
      sendJson(res, 200, body);
    } catch {
      sendJson(res, 502, { erreur: "site" });
    }
  }

  async function serveStatic(
    res: import("node:http").ServerResponse,
    rawPath: string,
  ): Promise<void> {
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      sendJson(res, 400, { erreur: "chemin" });
      return;
    }
    if (decoded.includes("\0") || decoded.includes("\\")) {
      sendJson(res, 404, { erreur: "introuvable" });
      return;
    }
    const target = resolve(distRoot, `.${decoded}`);
    if (target !== distRoot && !target.startsWith(distRoot + sep)) {
      sendJson(res, 404, { erreur: "introuvable" });
      return;
    }
    try {
      const info = await stat(target);
      const file = info.isDirectory() ? join(target, "index.html") : target;
      const body = await readFile(file);
      res.writeHead(200, {
        "Content-Type": CONTENT_TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": body.length,
      });
      res.end(body);
      return;
    } catch {
      // Adresse du site sans fichier : repli sur l'accueil, sauf si le nom
      // ressemble à un fichier (extension) — alors c'est un vrai 404.
      const lastSegment = decoded.split("/").pop() ?? "";
      if (lastSegment.includes(".")) {
        sendJson(res, 404, { erreur: "introuvable" });
        return;
      }
      try {
        const body = await readFile(join(distRoot, "index.html"));
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": body.length,
        });
        res.end(body);
      } catch {
        sendJson(res, 404, { erreur: "introuvable" });
      }
    }
  }

  const server = createServer((req, res) => {
    (async () => {
      // Site d'essai en ligne : les moteurs de recherche ne le proposent pas.
      if (options.publicHost !== undefined) {
        res.setHeader("X-Robots-Tag", "noindex");
        // Le site peut être hébergé ailleurs. Ces adresses ne rendent que des données publiques.
        if (req.url?.startsWith("/aide/")) res.setHeader("Access-Control-Allow-Origin", "*");
      }
      if (req.method !== "GET") {
        sendJson(res, 405, { erreur: "methode" });
        return;
      }
      if (!hostAllowed(req.headers.host, options.publicHost)) {
        sendJson(res, 403, { erreur: "hote" });
        return;
      }
      let url: URL;
      try {
        url = new URL(req.url ?? "/", "http://127.0.0.1");
      } catch {
        sendJson(res, 400, { erreur: "adresse" });
        return;
      }
      const path = url.pathname;
      if (path === "/aide/etat") {
        sendJson(res, 200, { version: 1 });
        return;
      }
      if (path === "/aide/gatherer/editions") {
        const slug = url.searchParams.get("slug");
        const lang = url.searchParams.get("lang");
        const page = url.searchParams.get("page");
        const name = url.searchParams.get("nom");
        if (
          slug === null ||
          !SLUG_PATTERN.test(slug) ||
          (lang !== "fr" && lang !== "en") ||
          (page !== null && !PAGE_PATTERN.test(page)) ||
          (name !== null && (name.trim() === "" || name.length > NAME_MAX))
        ) {
          sendJson(res, 400, { erreur: "parametres" });
          return;
        }
        try {
          if (page === null) {
            sendJson(res, 200, await editions(slug, lang, name));
          } else {
            // Une page à la fois : le site peut dire en direct où en est la lecture.
            const { printings, pages } = await editionsPage(slug, lang, Number(page), name);
            sendJson(res, 200, { page: Number(page), pages, editions: printings });
          }
        } catch (error) {
          if (error instanceof UnknownCard) sendJson(res, 404, { erreur: "carte" });
          else sendJson(res, 502, { erreur: "gatherer" });
        }
        return;
      }
      const image = IMAGES.flatMap(({ pattern, origin }) => {
        const file = pattern.exec(path)?.[1];
        return file === undefined ? [] : `${origin}${file}`;
      })[0];
      if (image !== undefined) {
        try {
          const response = await gathererFetch(image, "image/png");
          if (response.status !== 200) throw new Error("Gatherer indisponible");
          res.writeHead(200, {
            "Content-Type": "image/png",
            "Content-Length": response.body.length,
          });
          res.end(response.body);
        } catch {
          sendJson(res, 502, { erreur: "gatherer" });
        }
        return;
      }
      if (/^\/aide\/(gatherer|wizards)\/image\//.test(path)) {
        sendJson(res, 400, { erreur: "image" });
        return;
      }
      if (path === "/aide/deck/moxfield") {
        // Le site sait ainsi, avant le clic, s'il doit plutôt ouvrir Moxfield dans un onglet.
        const lecture = Boolean(
          options.publicHost ? options.moxfieldKey : options.pythonApp || options.moxfieldKey,
        );
        sendJson(res, 200, { lecture });
        return;
      }
      const deck = DECKS.flatMap(({ pattern, url: address }) => {
        const id = pattern.exec(path)?.[1];
        return id === undefined ? [] : [{ id, url: address(id) }];
      })[0];
      if (deck !== undefined) {
        const { pythonApp } = options;
        const isMoxfield = path.startsWith("/aide/deck/moxfield/");
        await sendDeck(res, () =>
          isMoxfield && pythonApp && !options.publicHost
            ? readMoxfieldDeck(pythonApp, deck.id)
            : isMoxfield
              ? fetchMoxfield(deck.url)
              : fetchDeck(deck.url),
        );
        return;
      }
      if (path.startsWith("/aide/")) {
        sendJson(res, 404, { erreur: "introuvable" });
        return;
      }
      await serveStatic(res, path);
    })().catch(() => {
      if (!res.headersSent) sendJson(res, 500, { erreur: "interne" });
      else res.end();
    });
  });
  return server;
}
