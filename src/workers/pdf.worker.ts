import { GATHERER_IMAGE_ORIGIN, GATHERER_UNAVAILABLE } from "../domain/card.ts";
import type { PrintPage } from "../domain/sheet.ts";
import { buildPdf } from "./build-pdf.ts";

type StartMessage = { type: "start"; jobId: string; pages: PrintPage[] };

async function loadImage(url: string): Promise<Uint8Array> {
  const isGatherer = url.startsWith(GATHERER_IMAGE_ORIGIN);
  const response = await fetch(
    isGatherer ? `/aide/gatherer/image/${url.slice(GATHERER_IMAGE_ORIGIN.length)}` : url,
  );
  // L'aide répond par une image, ou par du JSON en cas de panne. Tout le reste, 200 ou 404, est une
  // page du site servie sans elle.
  if (
    isGatherer &&
    !/^(image\/|application\/json)/.test(response.headers.get("content-type") ?? "")
  )
    throw new Error(GATHERER_UNAVAILABLE);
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
