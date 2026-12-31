import { GATHERER_IMAGE_ORIGIN, HELPER_MISSING, WIZARDS_IMAGE_ORIGIN } from "../domain/card.ts";
import type { PrintPage } from "../domain/sheet.ts";
import { buildPdf } from "./build-pdf.ts";

type StartMessage = { type: "start"; jobId: string; pages: PrintPage[] };

/** Ces sites ne laissent pas une page lire leurs images : l'aide locale les relit pour nous. */
const THROUGH_HELPER = [
  [GATHERER_IMAGE_ORIGIN, "/aide/gatherer/image/"],
  [WIZARDS_IMAGE_ORIGIN, "/aide/wizards/image/"],
] as const;

async function loadImage(url: string): Promise<Uint8Array> {
  const helper = THROUGH_HELPER.find(([origin]) => url.startsWith(origin));
  const response = await fetch(helper ? url.replace(helper[0], helper[1]) : url);
  // L'aide répond par une image, ou par du JSON en cas de panne. Tout le reste, 200 ou 404, est une
  // page du site servie sans elle.
  if (helper && !/^(image\/|application\/json)/.test(response.headers.get("content-type") ?? ""))
    throw new Error(HELPER_MISSING);
  if (!response.ok) throw new Error(`Image indisponible (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

self.addEventListener("message", async ({ data }: MessageEvent<StartMessage>) => {
  const { jobId, pages } = data;
  try {
    const bytes = await buildPdf({
      pages,
      loadImage,
      onProgress: (done, total) => self.postMessage({ type: "progress", jobId, done, total }),
    });
    self.postMessage({ type: "done", jobId, bytes }, { transfer: [bytes.buffer] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    self.postMessage({ type: "error", jobId, message });
  }
});
