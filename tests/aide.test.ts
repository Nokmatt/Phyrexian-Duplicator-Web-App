import { spawn, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { type AideOptions, createAide } from "../aide/server.ts";
import {
  cardJson,
  HASH_A,
  HASH_B,
  HASH_C,
  imageUrl,
  pageFromCards,
  pageFromPushes,
} from "./fixtures/gatherer.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

type FakeHandler = (
  url: string,
  init: RequestInit | undefined,
  callIndex: number,
) => Response | Promise<Response>;

type Started = {
  base: string;
  port: number;
  calls: string[];
  waits: number[];
  advance: (ms: number) => void;
  close: () => Promise<void>;
};

async function start(
  handler?: FakeHandler,
  options: Pick<AideOptions, "pythonApp" | "publicHost" | "moxfieldKey"> = {},
): Promise<Started> {
  const dist = await mkdtemp(join(tmpdir(), "aide-dist-"));
  await writeFile(join(dist, "index.html"), "<h1>accueil</h1>");
  await mkdir(join(dist, "assets"));
  await writeFile(join(dist, "assets", "app.js"), "console.log(1);");
  let clock = 0;
  const waits: number[] = [];
  const calls: string[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (handler === undefined) return new Response("inattendu", { status: 404 });
    return handler(url, init, calls.length - 1);
  };
  const server = createAide({
    ...options,
    dist,
    fetch: fakeFetch,
    wait: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
    now: () => clock,
  });
  await new Promise<void>((resolvePromise) => {
    server.listen(0, "127.0.0.1", () => resolvePromise());
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("pas d'adresse");
  return {
    base: `http://127.0.0.1:${address.port}`,
    port: address.port,
    calls,
    waits,
    advance: (ms) => {
      clock += ms;
    },
    close: () => new Promise<void>((resolvePromise) => server.close(() => resolvePromise())),
  };
}

function rawRequest(
  port: number,
  path: string,
  method = "GET",
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string }> {
  return new Promise((resolvePromise, reject) => {
    const req = request({ hostname: "127.0.0.1", port, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () =>
        resolvePromise({
          status: res.statusCode ?? 0,
          body: Buffer.concat(chunks).toString("utf8"),
        }),
      );
    });
    req.on("error", reject);
    req.end();
  });
}

function editionsHandler(pages: Record<string, string>): FakeHandler {
  return (url) => {
    const parsed = new URL(url);
    const key = `${parsed.pathname}?page=${parsed.searchParams.get("page") ?? "1"}`;
    const html = pages[key];
    return html === undefined
      ? new Response("absent", { status: 404 })
      : new Response(html, { status: 200 });
  };
}

test("E1 : le serveur sert dist et index.html pour une adresse du site", async () => {
  const started = await start();
  try {
    expect(await (await fetch(`${started.base}/`)).text()).toBe("<h1>accueil</h1>");
    expect(await (await fetch(`${started.base}/une/adresse`)).text()).toBe("<h1>accueil</h1>");
    expect(await (await fetch(`${started.base}/assets/app.js`)).text()).toBe("console.log(1);");
  } finally {
    await started.close();
  }
});

test("E1 : node aide/main.ts écoute sur le port de PORT et répond à l'état", async () => {
  const probe = createAide({ dist: ROOT });
  await new Promise<void>((r) => probe.listen(0, "127.0.0.1", () => r()));
  const address = probe.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  await new Promise<void>((r) => probe.close(() => r()));
  const child = spawn(process.execPath, ["aide/main.ts"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore",
  });
  try {
    const deadline = Date.now() + 5000;
    let ok = false;
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/aide/etat`);
        if (response.status === 200) {
          ok = true;
          break;
        }
      } catch {
        // Pas encore levé : on réessaie.
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(ok).toBe(true);
  } finally {
    child.kill();
  }
});

test("E2 : GET /aide/etat rend { version: 1 }", async () => {
  const started = await start();
  try {
    const response = await fetch(`${started.base}/aide/etat`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ version: 1 });
  } finally {
    await started.close();
  }
});

test("E3 : les éditions françaises sont lues sur toutes les pages", async () => {
  const started = await start(
    editionsHandler({
      "/prints/sol-ring/fr-fr?page=1": pageFromPushes(
        '{"totalPages":2}',
        cardJson({ resourceId: "res-1" }),
      ),
      "/prints/sol-ring/fr-fr?page=2": pageFromCards(
        cardJson({
          resourceId: "res-2",
          instanceName: "Anneau Solaire",
          imageUrls: { default: imageUrl(HASH_B) },
        }),
      ),
    }),
  );
  try {
    const response = await fetch(`${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr`);
    expect(response.status).toBe(200);
    const printings = (await response.json()) as { id: string; lang: string }[];
    expect(printings.map((p) => p.id)).toEqual(["res-1", "res-2"]);
    expect(printings.every((p) => p.lang === "fr")).toBe(true);
    expect(started.calls).toEqual([
      "https://gatherer.wizards.com/prints/sol-ring/fr-fr?page=1",
      "https://gatherer.wizards.com/prints/sol-ring/fr-fr?page=2",
    ]);
  } finally {
    await started.close();
  }
});

test("E3 : les éditions anglaises utilisent en-us et gardent la double face", async () => {
  const started = await start(
    editionsHandler({
      "/prints/sol-ring/en-us?page=1": pageFromCards(
        cardJson({
          resourceId: "res-en",
          instanceName: "Sol Ring",
          languageCode: "en-us",
          imageUrls: { default: imageUrl(HASH_B) },
          compositeCard: {
            compositeType: "Doublefaced",
            instanceName: "Back Face",
            imageUrls: { default: imageUrl(HASH_C) },
          },
        }),
      ),
    }),
  );
  try {
    const response = await fetch(`${started.base}/aide/gatherer/editions?slug=sol-ring&lang=en`);
    const printings = (await response.json()) as {
      lang: string;
      faces: { file: string }[];
    }[];
    expect(printings[0]?.lang).toBe("en");
    expect(printings[0]?.faces).toHaveLength(2);
    expect(started.calls[0]).toBe("https://gatherer.wizards.com/prints/sol-ring/en-us?page=1");
  } finally {
    await started.close();
  }
});

test("E3 : un slug invalide ou une langue inconnue rend 400 sans appeler Gatherer", async () => {
  const started = await start();
  try {
    for (const query of [
      "slug=Sol-Ring&lang=fr",
      "slug=..%2fetc&lang=fr",
      `slug=${"a".repeat(201)}&lang=fr`,
      "slug=sol-ring&lang=de",
      "lang=fr",
    ]) {
      const response = await fetch(`${started.base}/aide/gatherer/editions?${query}`);
      expect(response.status).toBe(400);
    }
    expect(started.calls).toEqual([]);
  } finally {
    await started.close();
  }
});

test("E3 : page=N rend une seule page et le total, puis la garde", async () => {
  const started = await start(
    editionsHandler({
      "/prints/sol-ring/fr-fr?page=2": pageFromPushes(
        '{"totalPages":3}',
        cardJson({ resourceId: "res-2" }),
      ),
    }),
  );
  try {
    const url = `${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr&page=2`;
    const answer = (await (await fetch(url)).json()) as {
      page: number;
      pages: number;
      editions: { id: string }[];
    };
    expect({ ...answer, editions: answer.editions.map((p) => p.id) }).toEqual({
      page: 2,
      pages: 3,
      editions: ["res-2"],
    });
    expect((await fetch(url)).status).toBe(200);
    expect(started.calls).toHaveLength(1);
    for (const page of ["0", "-1", "2.5", "x", "1000", ""]) {
      const bad = `${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr&page=${page}`;
      expect((await fetch(bad)).status).toBe(400);
    }
    expect(started.calls).toHaveLength(1);
  } finally {
    await started.close();
  }
});

test("Ticket 41, E13 : un nom à accents passe par la recherche, en anglais seulement", async () => {
  const name = "Lim-Dûl's Vault";
  const started = await start((url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname !== "/search") return new Response("absent", { status: 404 });
    expect(searchParams.get("cardPrints")).toBe("true");
    const vault = { oracleName: name, languageCode: "en-us" };
    return searchParams.get("searchTerm") === name
      ? new Response(
          pageFromCards(
            cardJson({ ...vault, resourceId: "vault" }),
            cardJson({ ...vault, resourceId: "autre", oracleName: "Lim-Dûl's Hex" }),
          ),
        )
      : new Response(pageFromPushes());
  });
  const ask = (lang: string, nom?: string) =>
    fetch(
      `${started.base}/aide/gatherer/editions?${new URLSearchParams({
        slug: "lim-duls-vault",
        lang,
        page: "1",
        ...(nom === undefined ? {} : { nom }),
      })}`,
    );
  try {
    expect((await ask("fr", name)).status).toBe(404);
    expect(started.calls).toHaveLength(1);
    const found = (await (await ask("en", name)).json()) as {
      pages: number;
      editions: { id: string }[];
    };
    expect(found.pages).toBe(1);
    expect(found.editions.map((edition) => edition.id)).toEqual(["vault"]);
    expect(started.calls).toHaveLength(3);
    // Gardée comme les autres pages.
    expect((await ask("en", name)).status).toBe(200);
    expect(started.calls).toHaveLength(3);
    for (const bad of ["", " ", "a".repeat(201)]) expect((await ask("en", bad)).status).toBe(400);
    expect(started.calls).toHaveLength(3);
  } finally {
    await started.close();
  }
});

test("Ticket 41, E13 : rien dans la recherche, la carte est absente", async () => {
  const started = await start((url) =>
    url.includes("/search?")
      ? new Response(pageFromCards(cardJson({ oracleName: "Autre", languageCode: "en-us" })))
      : new Response("absent", { status: 404 }),
  );
  try {
    const url = `${started.base}/aide/gatherer/editions?slug=inconnue&lang=en&page=1&nom=Inconnue`;
    const response = await fetch(url);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ erreur: "carte" });
  } finally {
    await started.close();
  }
});

test("E8 : une carte absente de Gatherer rend 404, sans nouvel essai", async () => {
  const started = await start(() => new Response("absente", { status: 404 }));
  try {
    const response = await fetch(`${started.base}/aide/gatherer/editions?slug=inconnue&lang=fr`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ erreur: "carte" });
    expect(started.calls).toHaveLength(1);
  } finally {
    await started.close();
  }
});

test("E6 : une requête attend la fin du contenu de la précédente", async () => {
  let open = 0;
  let most = 0;
  const started = await start(() => {
    open += 1;
    most = Math.max(most, open);
    const body = new ReadableStream({
      async start(controller) {
        await new Promise((r) => setTimeout(r, 30));
        controller.enqueue(new TextEncoder().encode("png"));
        open -= 1;
        controller.close();
      },
    });
    return new Response(body, { status: 200 });
  });
  try {
    const answers = await Promise.all(
      [HASH_A, HASH_B, HASH_C].map((hash) =>
        fetch(`${started.base}/aide/gatherer/image/medium/${hash}.png`),
      ),
    );
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    expect(most).toBe(1);
  } finally {
    await started.close();
  }
});

test("E4 : l'image est relue sur gatherer-static et renvoyée en PNG", async () => {
  const started = await start((_url, init) => {
    expect(init?.headers).toMatchObject({ "User-Agent": "PhyrexianFoundry/1.0" });
    return new Response("octets-png", {
      status: 200,
      headers: { "Content-Type": "image/png" },
    });
  });
  try {
    const response = await fetch(`${started.base}/aide/gatherer/image/medium/${HASH_A}.png`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(await response.text()).toBe("octets-png");
    expect(started.calls).toEqual([
      `https://gatherer-static.wizards.com/Cards/medium/${HASH_A}.png`,
    ]);
  } finally {
    await started.close();
  }
});

test("Ticket 37, E5 : l'aide relit une image de Wizards, et refuse toute autre adresse", async () => {
  const started = await start(
    () => new Response("image", { headers: { "Content-Type": "image/png" } }),
  );
  try {
    for (const path of ["2023/lci/fr_4f1e1b404a.png", "2025/fin/d7HaGQos5Ezg/en_72686647b6.png"]) {
      const response = await fetch(`${started.base}/aide/wizards/image/${path}`);
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(started.calls.at(-1)).toBe(`https://media.wizards.com/${path}`);
    }
    for (const bad of [
      "2023/lci/4f1e1b404a.png",
      "2023/lci/fr_4f1e1b404a.jpg",
      "2023/%2e%2e/fr_4f1e1b404a.png",
      "2023/lci/fr_4f1e1b404a.png/x",
      "https://ailleurs.test/fr_4f1e1b404a.png",
    ])
      expect((await fetch(`${started.base}/aide/wizards/image/${bad}`)).status).toBe(400);
    expect(started.calls).toHaveLength(2);
  } finally {
    await started.close();
  }
});

test("E4 : un nom d'image invalide rend 400 sans appeler Gatherer", async () => {
  const started = await start();
  try {
    for (const name of ["xyz.png", `${"a".repeat(63)}.png`, `${"g".repeat(64)}.png`]) {
      const response = await fetch(`${started.base}/aide/gatherer/image/medium/${name}`);
      expect(response.status).toBe(400);
    }
    expect(started.calls).toEqual([]);
  } finally {
    await started.close();
  }
});

test("E5 : un Host étranger est refusé", async () => {
  const started = await start();
  try {
    const result = await rawRequest(started.port, "/aide/etat", "GET", {
      Host: "evil.example",
    });
    expect(result.status).toBe(403);
  } finally {
    await started.close();
  }
});

test("en ligne, l'aide répond à son nom public et à lui seul", async () => {
  const server = createAide({ dist: ROOT, publicHost: "foundry.example" });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", () => done()));
  try {
    const { port } = server.address() as { port: number };
    const ask = (Host: string) => rawRequest(port, "/aide/etat", "GET", { Host });
    expect((await ask("foundry.example")).status).toBe(200);
    expect((await ask("evil.example")).status).toBe(403);
    const { headers } = await fetch(`http://localhost:${port}/aide/etat`);
    expect(headers.get("access-control-allow-origin")).toBe("*");
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});

test("E5 : une méthode autre que GET est refusée", async () => {
  const started = await start();
  try {
    const result = await rawRequest(started.port, "/aide/etat", "POST");
    expect(result.status).toBe(405);
  } finally {
    await started.close();
  }
});

test("E5 : un chemin qui sort de dist est refusé, brut et encodé", async () => {
  const started = await start();
  try {
    for (const path of ["/../package.json", "/%2e%2e%2fpackage.json"]) {
      const result = await rawRequest(started.port, path);
      expect(result.status).toBe(404);
      expect(result.body).not.toContain('"name": "phyrexian-foundry"');
    }
  } finally {
    await started.close();
  }
});

test("E6 : un 429 suivi d'un succès réessaie en respectant Retry-After", async () => {
  let calls = 0;
  const started = await start(() => {
    calls += 1;
    if (calls === 1) {
      return new Response("trop", {
        status: 429,
        headers: { "Retry-After": "1" },
      });
    }
    return new Response(pageFromCards(cardJson()), { status: 200 });
  });
  try {
    const response = await fetch(`${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr`);
    expect(response.status).toBe(200);
    expect(calls).toBe(2);
    expect(started.waits).toContain(1000);
  } finally {
    await started.close();
  }
});

test("E6 : Retry-After est plafonné à 60 s", async () => {
  let calls = 0;
  const started = await start(() => {
    calls += 1;
    if (calls === 1) {
      return new Response("trop", {
        status: 503,
        headers: { "Retry-After": "120" },
      });
    }
    return new Response(pageFromCards(cardJson()), { status: 200 });
  });
  try {
    const response = await fetch(`${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr`);
    expect(response.status).toBe(200);
    expect(started.waits).toContain(60_000);
  } finally {
    await started.close();
  }
});

test("E6 : au moins 250 ms séparent deux départs vers Gatherer", async () => {
  const started = await start(
    editionsHandler({
      "/prints/sol-ring/fr-fr?page=1": pageFromPushes(
        '{"totalPages":2}',
        cardJson({ resourceId: "res-1" }),
      ),
      "/prints/sol-ring/fr-fr?page=2": pageFromCards(cardJson({ resourceId: "res-2" })),
    }),
  );
  try {
    await fetch(`${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr`);
    expect(started.waits).toContain(250);
  } finally {
    await started.close();
  }
});

test("E7 : une liste relue ne provoque aucune nouvelle requête", async () => {
  const started = await start(
    editionsHandler({
      "/prints/sol-ring/fr-fr?page=1": pageFromCards(cardJson()),
    }),
  );
  try {
    const url = `${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr`;
    expect((await fetch(url)).status).toBe(200);
    expect((await fetch(url)).status).toBe(200);
    expect(started.calls).toHaveLength(1);
  } finally {
    await started.close();
  }
});

test("E7 : une liste vide n'est jamais gardée", async () => {
  const started = await start(editionsHandler({ "/prints/vide/fr-fr?page=1": pageFromPushes() }));
  try {
    const url = `${started.base}/aide/gatherer/editions?slug=vide&lang=fr`;
    expect(await (await fetch(url)).json()).toEqual([]);
    expect(await (await fetch(url)).json()).toEqual([]);
    expect(started.calls).toHaveLength(2);
  } finally {
    await started.close();
  }
});

test("E7 : le cache expire après 24 h", async () => {
  const started = await start(
    editionsHandler({
      "/prints/sol-ring/fr-fr?page=1": pageFromCards(cardJson()),
    }),
  );
  try {
    const url = `${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr`;
    await fetch(url);
    started.advance(24 * 60 * 60 * 1000 + 1);
    await fetch(url);
    expect(started.calls).toHaveLength(2);
  } finally {
    await started.close();
  }
});

test("E7 : le cache garde 3 000 pages au plus", async () => {
  const started = await start(
    editionsHandler(
      Object.fromEntries(
        Array.from({ length: 3001 }, (_, index) => [
          `/prints/carte-${index}/fr-fr?page=1`,
          pageFromCards(cardJson({ resourceId: `res-${index}` })),
        ]),
      ),
    ),
  );
  try {
    for (let index = 0; index < 3001; index += 1) {
      await fetch(`${started.base}/aide/gatherer/editions?slug=carte-${index}&lang=fr`);
    }
    expect(started.calls).toHaveLength(3001);
    await fetch(`${started.base}/aide/gatherer/editions?slug=carte-0&lang=fr`);
    expect(started.calls).toHaveLength(3002);
  } finally {
    await started.close();
  }
});

test("E8 : trois pannes donnent 502 gatherer et le serveur répond encore", async () => {
  const started = await start(() => new Response("panne", { status: 503 }));
  try {
    const response = await fetch(`${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr`);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ erreur: "gatherer" });
    expect(started.calls).toHaveLength(3);
    expect((await fetch(`${started.base}/aide/etat`)).status).toBe(200);
  } finally {
    await started.close();
  }
});

test("E8 : une page en panne rend 502 et la liste incomplète n'est pas gardée", async () => {
  let pageTwoDown = true;
  const started = await start((url) => {
    if (url.endsWith("page=2") && pageTwoDown) {
      return new Response("panne", { status: 500 });
    }
    if (url.endsWith("page=2")) {
      return new Response(pageFromCards(cardJson({ resourceId: "res-2" })), {
        status: 200,
      });
    }
    return new Response(pageFromPushes('{"totalPages":2}', cardJson({ resourceId: "res-1" })), {
      status: 200,
    });
  });
  try {
    const url = `${started.base}/aide/gatherer/editions?slug=sol-ring&lang=fr`;
    expect((await fetch(url)).status).toBe(502);
    pageTwoDown = false;
    const retry = await fetch(url);
    expect(retry.status).toBe(200);
    const printings = (await retry.json()) as { id: string }[];
    expect(printings.map((p) => p.id)).toEqual(["res-1", "res-2"]);
  } finally {
    await started.close();
  }
});

test("Limite : doublon, accolades et guillemets, carte sans image", async () => {
  const started = await start(
    editionsHandler({
      "/prints/mixte/fr-fr?page=1": pageFromPushes(
        '{"totalPages":2}',
        cardJson({
          resourceId: "res-text",
          text: 'Texte {avec} "guillemets" et \\ fin',
        }),
      ),
      "/prints/mixte/fr-fr?page=2": pageFromCards(
        cardJson({ resourceId: "res-text" }),
        cardJson({ resourceId: "res-noimg" }).replace(/"imageUrls":\{[^}]*\}/, '"imageUrls":{}'),
        cardJson({ resourceId: "res-3", imageUrls: { default: imageUrl(HASH_A) } }),
      ),
    }),
  );
  try {
    const response = await fetch(`${started.base}/aide/gatherer/editions?slug=mixte&lang=fr`);
    const printings = (await response.json()) as { id: string }[];
    expect(printings.map((p) => p.id)).toEqual(["res-text", "res-3"]);
  } finally {
    await started.close();
  }
});

test("E9 : package.json expose le script aide sur node aide/main.ts", async () => {
  const pkg = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  expect(pkg.scripts.aide).toBe("node aide/main.ts");
});

test("40 E6 : un deck se lit par son numéro, une seule fois, à une adresse fixe", async () => {
  const aide = await start(() => Response.json({ cards: [] }));
  try {
    const ok = await fetch(`${aide.base}/aide/deck/archidekt/42`);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ cards: [] });
    expect((await fetch(`${aide.base}/aide/deck/moxfield/abcDEF_123`)).status).toBe(200);
    const addresses = [
      "https://archidekt.com/api/decks/42/",
      "https://api2.moxfield.com/v3/decks/all/abcDEF_123",
    ];
    expect(aide.calls).toEqual(addresses);
    for (const path of [
      "archidekt/abc",
      "archidekt/42/x",
      "archidekt/https:%2F%2Fexemple.fr",
      "moxfield/a%2Fb%2Fcdefg",
      "autre/42",
    ])
      expect((await fetch(`${aide.base}/aide/deck/${path}`)).status).toBe(404);
    expect(aide.calls).toEqual(addresses);
  } finally {
    await aide.close();
  }
});

test("40 E4+E7 : absence, refus et panne sont transmis sans nouvel essai", async () => {
  for (const [status, expected] of [
    [404, 404],
    [403, 403],
    [429, 403],
    [500, 502],
  ] as const) {
    const aide = await start(() => new Response("non", { status }));
    try {
      expect((await fetch(`${aide.base}/aide/deck/moxfield/abcDEF_123`)).status).toBe(expected);
      expect(aide.calls).toHaveLength(1);
    } finally {
      await aide.close();
    }
  }
});

test("111 E5 : la clé ne part que vers Moxfield, une demande par seconde, et ne revient jamais", async () => {
  for (const [moxfieldKey, name, value] of [
    ["Foundry-essai/1", "user-agent", "Foundry-essai/1"],
    ["X-Cle: secrete", "x-cle", "secrete"],
    [undefined, "user-agent", "PhyrexianFoundry/1.0"],
  ] as const) {
    const sent: Headers[] = [];
    const aide = await start(
      (_, init) => {
        sent.push(new Headers(init?.headers));
        return Response.json({ cards: [] });
      },
      { moxfieldKey },
    );
    try {
      const answer = await fetch(`${aide.base}/aide/deck/moxfield/abcDEF_123`);
      expect(await answer.text()).toBe('{"cards":[]}');
      await fetch(`${aide.base}/aide/deck/moxfield/abcDEF_123`);
      await fetch(`${aide.base}/aide/deck/archidekt/42`);
      expect(sent.map((headers) => headers.get(name) === value)).toEqual([
        true,
        true,
        moxfieldKey === undefined,
      ]);
      expect(aide.waits).toEqual([1000]);
    } finally {
      await aide.close();
    }
  }
});

test("112 E1 : l'aide dit si elle peut lire Moxfield, sans rien demander ni montrer la clé", async () => {
  const pythonApp = { python: "/absent/python", folder: "/absent" };
  for (const [options, lecture] of [
    [{}, false],
    [{ pythonApp }, true],
    [{ pythonApp, publicHost: "127.0.0.1" }, false],
    [{ moxfieldKey: "secrete", publicHost: "127.0.0.1" }, true],
  ] as const) {
    const aide = await start(undefined, options);
    try {
      const answer = await fetch(`${aide.base}/aide/deck/moxfield`);
      expect(await answer.json()).toEqual({ lecture });
      expect(aide.calls).toEqual([]);
    } finally {
      await aide.close();
    }
  }
});

const PYTHON = process.env.FOUNDRY_PYTHON ?? "python3";
const hasPython = spawnSync(PYTHON, ["--version"]).status === 0;

/** Une fausse application : mêmes noms que la vraie, aucune demande au réseau. */
async function fakePythonApp(status: number) {
  const folder = await mkdtemp(join(tmpdir(), "aide-python-"));
  await writeFile(
    join(folder, "requests.py"),
    `class Session:
    def __init__(self):
        self.headers, self.hooks = {}, {"response": []}
`,
  );
  await writeFile(
    join(folder, "gatherer.py"),
    `HEADERS = {"User-Agent": "Essai/1.0"}
class Answer:
    status_code = ${status}
    def __init__(self, url, session): self.url, self.agent = url, session.headers["User-Agent"]
    def json(self): return {"url": self.url, "agent": self.agent, "nom": "É"}
def parse_moxfield(url, session, logger=None):
    print("[MOXFIELD] journal")
    for hook in session.hooks["response"]: hook(Answer(url, session))
    raise ValueError("refus")
`,
  );
  return { python: PYTHON, folder };
}

test.skipIf(!hasPython)("52 : sur le PC, l'application Python lit le deck Moxfield", async () => {
  for (const [status, expected] of [
    [200, 200],
    [404, 404],
    [403, 403],
    [500, 502],
  ] as const) {
    const aide = await start(undefined, { pythonApp: await fakePythonApp(status) });
    try {
      const answer = await fetch(`${aide.base}/aide/deck/moxfield/-abcDEF_123`);
      expect(answer.status).toBe(expected);
      if (status === 200)
        expect(await answer.json()).toEqual({
          url: "https://moxfield.com/decks/-abcDEF_123",
          agent: "Essai/1.0",
          nom: "É",
        });
      expect(aide.calls).toEqual([]);
    } finally {
      await aide.close();
    }
  }
});

test("52 : application absente du PC, une panne claire ; en ligne, elle n'est jamais lancée", async () => {
  const pythonApp = { python: "/absent/python", folder: "/absent" };
  const local = await start(undefined, { pythonApp });
  const online = await start(() => new Response("non", { status: 403 }), {
    pythonApp,
    publicHost: "127.0.0.1",
  });
  try {
    expect((await fetch(`${local.base}/aide/deck/moxfield/abcDEF_123`)).status).toBe(502);
    expect(local.calls).toEqual([]);
    await fetch(`${online.base}/aide/deck/moxfield/abcDEF_123`);
    expect(online.calls).toHaveLength(1);
  } finally {
    await local.close();
    await online.close();
  }
});
