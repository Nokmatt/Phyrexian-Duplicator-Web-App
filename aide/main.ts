import { fileURLToPath } from "node:url";
import { createAide } from "./server.ts";

const portRaw = process.env.PORT ?? "4180";
const port = Number(portRaw);
const listenPort = Number.isInteger(port) && port >= 0 && port <= 65535 ? port : 4180;
const dist = fileURLToPath(new URL("../dist/", import.meta.url));

const server = createAide({ dist });
server.listen(listenPort, "127.0.0.1", () => {
  console.log(`Aide locale : http://127.0.0.1:${listenPort}`);
});
