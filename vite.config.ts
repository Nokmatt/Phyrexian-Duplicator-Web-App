import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * Ce que la page a le droit de charger. Aucun script d'ailleurs ; les images et les listes viennent de
 * plusieurs sites, en HTTPS ; l'aide locale est la seule adresse sans HTTPS.
 */
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https: http://127.0.0.1:*",
  "connect-src 'self' blob: data: https: http://127.0.0.1:*",
  "worker-src 'self' blob:",
  "object-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/** Posée à la construction seulement : le mode de développement a besoin de ses propres scripts. */
const policy: Plugin = {
  name: "politique-de-contenu",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: POLICY },
      injectTo: "head-prepend",
    },
  ],
};

export default defineConfig({
  plugins: [react(), policy],
  worker: { format: "es" },
});
