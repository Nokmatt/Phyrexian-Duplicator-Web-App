// Construit le site pour GitHub Pages, dans `dist-pages/`.
// GitHub Pages ne connaît que des fichiers : chaque adresse du site reçoit donc sa copie de la page.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { build } from "vite";

const OUT = "dist-pages";
const BASE = process.env.PAGES_BASE ?? "/Phyrexian-Duplicator-Web-App/";
const LEGAL = [
  "conditions",
  "mentions",
  "confidentialite",
  "cookies",
  "propriete",
  "credits",
  "contact",
];

// Gatherer et les liens de decks passent par ce serveur, décrit dans `render.yaml`.
process.env.VITE_AIDE_URL ??= "https://phyrexian-foundry-aide.onrender.com";

await build({ base: BASE, build: { outDir: OUT, emptyOutDir: true } });

const index = join(OUT, "index.html");
// Site d'essai : les moteurs de recherche ne le proposent pas.
writeFileSync(
  index,
  readFileSync(index, "utf8").replace(
    "<title>",
    '<meta name="robots" content="noindex" />\n    <title>',
  ),
);
const pages = ["library", "incubator", "augur", ...LEGAL.map((page) => `legal/${page}`), "404"];
for (const page of pages) {
  const file = join(OUT, `${page}.html`);
  mkdirSync(dirname(file), { recursive: true });
  cpSync(index, file);
}
// Sans ce fichier, GitHub Pages passe le site dans Jekyll.
writeFileSync(join(OUT, ".nojekyll"), "");
