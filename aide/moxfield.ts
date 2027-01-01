import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

/** L'application Python installée sur ce PC : son interpréteur et son dossier. */
export type PythonApp = { python: string; folder: string };

const SCRIPT = fileURLToPath(new URL("./moxfield.py", import.meta.url));
const TIMEOUT_MS = 30_000;
const MAX_BYTES = 20 * 1024 * 1024;

/** Lit un deck Moxfield par l'application Python. Sans shell : l'identifiant reste un simple argument. */
export function readMoxfieldDeck(
  { python, folder }: PythonApp,
  id: string,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    execFile(
      python,
      // « -B » : rien n'est écrit dans le dossier de l'application.
      ["-B", "-X", "utf8", SCRIPT, folder, id],
      { timeout: TIMEOUT_MS, maxBuffer: MAX_BYTES, windowsHide: true },
      (error, stdout) => {
        if (error) return reject(error);
        try {
          resolve(JSON.parse(stdout) as { status: number; body: unknown });
        } catch (cause) {
          reject(cause);
        }
      },
    );
  });
}
