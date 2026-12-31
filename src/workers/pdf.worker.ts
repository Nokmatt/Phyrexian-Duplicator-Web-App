import type { PrintPage } from "../domain/sheet.ts";
import { buildPdf, ImageError } from "./build-pdf.ts";
import { loadImage } from "./load-image.ts";

type StartMessage = { type: "start"; jobId: string; pages: PrintPage[] };

self.addEventListener("message", async ({ data }: MessageEvent<StartMessage>) => {
  const { jobId, pages } = data;
  try {
    const bytes = await buildPdf({
      pages,
      loadImage: (url) => loadImage(url),
      onProgress: (done, total) => self.postMessage({ type: "progress", jobId, done, total }),
    });
    self.postMessage({ type: "done", jobId, bytes }, { transfer: [bytes.buffer] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    const imageUrl = error instanceof ImageError ? error.url : undefined;
    self.postMessage({ type: "error", jobId, message, imageUrl });
  }
});
