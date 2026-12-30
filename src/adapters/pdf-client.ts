import * as v from "valibot";
import type { CutMarks, Placement } from "../domain/sheet.ts";

const WorkerMessage = v.variant("type", [
  v.object({
    type: v.literal("progress"),
    jobId: v.string(),
    done: v.number(),
    total: v.number(),
  }),
  v.object({ type: v.literal("done"), jobId: v.string(), bytes: v.instance(Uint8Array) }),
  v.object({ type: v.literal("error"), jobId: v.string(), message: v.string() }),
]);

/** Fabrique le PDF hors de l'écran. Le worker s'arrête toujours : fin, erreur ou annulation. */
export function createPdf(
  pages: Placement[][],
  marks: CutMarks[],
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const jobId = crypto.randomUUID();
    const worker = new Worker(new URL("../workers/pdf.worker.ts", import.meta.url), {
      type: "module",
    });
    const finish = () => {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
    };
    const fail = (error: unknown) => {
      finish();
      reject(error);
    };
    const cancel = () => fail(signal.reason);

    signal.addEventListener("abort", cancel);
    worker.addEventListener("error", () => fail(new Error("Le moteur PDF s'est arrêté")));
    worker.addEventListener("message", ({ data }) => {
      const parsed = v.safeParse(WorkerMessage, data);
      if (!parsed.success) {
        fail(new Error("Réponse inattendue du moteur PDF"));
        return;
      }
      const message = parsed.output;
      if (message.jobId !== jobId) return;
      if (message.type === "progress") {
        onProgress(message.done, message.total);
      } else if (message.type === "error") {
        fail(new Error(message.message));
      } else {
        finish();
        resolve(new Blob([message.bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }));
      }
    });
    worker.postMessage({ type: "start", jobId, pages, marks });
  });
}
