import type { CutMarks, Placement } from "../domain/sheet.ts";
import { buildPdf } from "./build-pdf.ts";

type StartMessage = { type: "start"; jobId: string; pages: Placement[][]; marks: CutMarks[] };

async function loadImage(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Image indisponible (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

self.addEventListener("message", async ({ data }: MessageEvent<StartMessage>) => {
  const { jobId, pages, marks } = data;
  try {
    const bytes = await buildPdf({
      pages,
      marks,
      loadImage,
      onProgress: (done, total) => self.postMessage({ type: "progress", jobId, done, total }),
    });
    self.postMessage({ type: "done", jobId, bytes }, { transfer: [bytes.buffer] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    self.postMessage({ type: "error", jobId, message });
  }
});
