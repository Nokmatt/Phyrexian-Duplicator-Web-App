import * as v from "valibot";
import { type Card, WIZARDS_IMAGE_ORIGIN, WIZARDS_PATH_PATTERN } from "../domain/card.ts";
import type { Printing } from "../domain/printing.ts";
import { sitePath } from "./site-path.ts";

/** Un jeton du catalogue : numéro, oracleId, nom anglais, nom français, chemin de l'image. */
const TokenRow = v.looseTuple([
  v.pipe(v.string(), v.minLength(1)),
  v.pipe(v.string(), v.uuid()),
  v.pipe(v.string(), v.minLength(1)),
  v.pipe(v.string(), v.minLength(1)),
  // Le PDF ne lit pas encore les quelques images « .webp ».
  v.pipe(v.string(), v.regex(/^[\w/]+\.png$/)),
]);
const TokenSet = v.object({
  name: v.string(),
  released_at: v.string(),
  cards: v.array(v.unknown()),
});

export type WizardsToken = {
  oracleId: string;
  name: string;
  frenchName: string;
  set: string;
  setName: string;
  number: string;
  releasedAt: string;
  /** Adresse de chaque image, sans l'origine. */
  files: { fr: string; en: string };
};

/** Du plus récent au plus ancien. Une ligne ou une extension mal formée est ignorée. */
export function readCatalogue(raw: unknown): WizardsToken[] {
  const sets = v.safeParse(v.record(v.string(), v.unknown()), raw);
  if (!sets.success) return [];
  return Object.entries(sets.output)
    .flatMap(([set, value]) => {
      const parsed = v.safeParse(TokenSet, value);
      if (!parsed.success) return [];
      const { name: setName, released_at: releasedAt, cards } = parsed.output;
      return cards.flatMap((card) => {
        const row = v.safeParse(TokenRow, card);
        if (!row.success) return [];
        const [number, oracleId, name, frenchName, path] = row.output;
        const slash = path.lastIndexOf("/") + 1;
        const file = (lang: "fr" | "en") => `${path.slice(0, slash)}${lang}_${path.slice(slash)}`;
        const files = { fr: file("fr"), en: file("en") };
        if (!WIZARDS_PATH_PATTERN.test(files.fr)) return [];
        return [{ oracleId, name, frenchName, set, setName, number, releasedAt, files }];
      });
    })
    .sort((a, b) => (a.releasedAt < b.releasedAt ? 1 : a.releasedAt > b.releasedAt ? -1 : 0));
}

/** Une seule lecture par visite. Une panne se retente à la demande suivante. */
const catalogues = new Map<typeof fetch, Promise<WizardsToken[]>>();

function loadTokens(): Promise<WizardsToken[]> {
  const send = fetch;
  const known = catalogues.get(send);
  if (known) return known;
  const loading = (async () => {
    const response = await send(sitePath("catalogues/jetons.json"));
    if (!response.ok) throw new Error(`Catalogue illisible : ${response.status}`);
    return readCatalogue(await response.json());
  })();
  catalogues.set(send, loading);
  loading.catch(() => catalogues.delete(send));
  return loading;
}

const fold = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replaceAll("’", "'")
    .toLowerCase()
    .trim();

/** « Trésor » désigne le jeton « Treasure » : Scryfall ne connaît pas ce nom français. */
export async function findFrenchToken(
  name: string,
): Promise<{ name: string; oracleId: string } | undefined> {
  // Sans le catalogue, la recherche habituelle continue avec le nom écrit.
  const tokens = await loadTokens().catch(() => []);
  const wanted = fold(name);
  const token = tokens.find(({ frenchName }) => fold(frenchName) === wanted);
  return token && { name: token.name, oracleId: token.oracleId };
}

/** Les images de Wizards pour ce jeton : même `oracleId`, jamais seulement le même nom. */
export async function listWizardsPrintings(card: Card): Promise<Printing[]> {
  if (card.oracleId === undefined || card.faces.length !== 1) return [];
  const tokens = (await loadTokens()).filter(({ oracleId }) => oracleId === card.oracleId);
  return (["fr", "en"] as const).flatMap((lang) =>
    tokens.map(({ set, setName, number, releasedAt, files }) => {
      const url = `${WIZARDS_IMAGE_ORIGIN}${files[lang]}`;
      return {
        card: {
          ...card,
          id: `wizards:${files[lang]}`,
          set,
          number,
          lang,
          faces: card.faces.map((face) => ({ ...face, previewUrl: url, originalUrl: url })),
        },
        source: "wizards" as const,
        setName,
        releasedAt,
        fullArt: false,
        foil: false,
        highRes: undefined,
      };
    }),
  );
}
