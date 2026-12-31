import { aidePath } from "../domain/aide-path.ts";
import { GATHERER_IMAGE_ORIGIN, HELPER_MISSING, WIZARDS_IMAGE_ORIGIN } from "../domain/card.ts";

/** Ces sites ne laissent pas une page lire leurs images : l'aide locale les relit pour nous. */
const THROUGH_HELPER = [
  [GATHERER_IMAGE_ORIGIN, aidePath("gatherer/image/")],
  [WIZARDS_IMAGE_ORIGIN, aidePath("wizards/image/")],
] as const;
/** Attente avant chaque nouvel essai. */
const RETRY_DELAYS_MS = [500, 2_000];

type Options = { fetch?: typeof fetch; wait?: (ms: number) => Promise<void> };
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Une panne qui peut passer : le réseau coupé, trop de demandes ou un serveur en difficulté. */
const isPassing = (response: Response | null) =>
  response === null || response.status === 429 || response.status >= 500;

/** Télécharge l'image d'origine, sans la modifier. */
export async function loadImage(
  url: string,
  { fetch: send = fetch, wait = pause }: Options = {},
): Promise<Uint8Array> {
  const helper = THROUGH_HELPER.find(([origin]) => url.startsWith(origin));
  const address = helper ? url.replace(helper[0], helper[1]) : url;
  for (let attempt = 0; ; attempt += 1) {
    const response = await send(address).catch(() => null);
    // L'aide répond par une image, ou par du JSON en cas de panne. Tout le reste, 200 ou 404, est une
    // page du site servie sans elle.
    if (
      helper &&
      response &&
      !/^(image\/|application\/json)/.test(response.headers.get("content-type") ?? "")
    )
      throw new Error(HELPER_MISSING);
    // Une coupure au milieu du fichier se retente aussi.
    const bytes = response?.ok ? await response.arrayBuffer().catch(() => null) : null;
    if (bytes) return new Uint8Array(bytes);
    const delay = RETRY_DELAYS_MS[attempt];
    if (delay === undefined || !(response?.ok || isPassing(response)))
      throw new Error(`Image indisponible (${response?.status ?? "réseau"})`);
    await wait(delay);
  }
}
