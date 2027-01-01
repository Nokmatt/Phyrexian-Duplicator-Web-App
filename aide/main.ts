import { fileURLToPath } from "node:url";
import { createAide } from "./server.ts";

const portRaw = process.env.PORT ?? "4180";
const port = Number(portRaw);
const listenPort = Number.isInteger(port) && port >= 0 && port <= 65535 ? port : 4180;
const dist = fileURLToPath(new URL("../dist/", import.meta.url));

/** Donné par l'hébergeur Render. Sans lui, l'aide n'écoute que ce PC. */
const publicHost = process.env.RENDER_EXTERNAL_HOSTNAME || undefined;

/** Donnés par le lanceur de ce PC. Sans eux, les decks Moxfield sont demandés directement. */
const { FOUNDRY_PYTHON: python, FOUNDRY_PYTHON_APP: folder } = process.env;
const pythonApp = python && folder ? { python, folder } : undefined;

/** Donnée par Moxfield et gardée par l'hébergeur. Sans elle, Moxfield refuse, et le site le dit. */
const moxfieldKey = process.env.MOXFIELD_KEY || undefined;

const server = createAide({ dist, publicHost, pythonApp, moxfieldKey });
server.listen(listenPort, publicHost ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`Aide : ${publicHost ? `https://${publicHost}` : `http://127.0.0.1:${listenPort}`}`);
});
