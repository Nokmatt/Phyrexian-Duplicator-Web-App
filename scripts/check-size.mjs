import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

/** Poids maximal du code chargé à l'ouverture du site, compressé. Le worker PDF est chargé à part. */
const LIMIT_KB = 150;

const html = readFileSync("dist/index.html", "utf8");
const loaded = readdirSync("dist/assets").filter((file) => html.includes(file));
const total = loaded.reduce(
  (sum, file) => sum + gzipSync(readFileSync(`dist/assets/${file}`)).length / 1000,
  0,
);
console.log(`Poids à l'ouverture : ${total.toFixed(1)} ko sur ${LIMIT_KB} ko permis`);
if (loaded.length === 0 || total > LIMIT_KB) process.exit(1);
