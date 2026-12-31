import type { PrintPage } from "../domain/sheet.ts";
import { buildPdf, ImageError } from "./build-pdf.ts";
import { lighten } from "./lighten.ts";
import { loadImage } from "./load-image.ts";

type StartMessage = { type: "start"; jobId: string; pages: PrintPage[]; light: boolean };

self.addEventListener("message", async ({ data }: MessageEvent<StartMessage>) => {
  const { jobId, pages, light } = data;
  try {
    const bytes = await buildPdf({
      pages,
      loadImage: async (url) => {
        const bytes = await loadImage(url);
        return light ? lighten(bytes) : bytes;
      },
      onProgress: (done, total) => self.postMessage({ type: "progress", jobId, done, total }),
    });
    self.postMessage({ type: "done", jobId, bytes }, { transfer: [bytes.buffer] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    const imageUrl = error instanceof ImageError ? error.url : undefined;
    self.postMessage({ type: "error", jobId, message, imageUrl });
  }
});
