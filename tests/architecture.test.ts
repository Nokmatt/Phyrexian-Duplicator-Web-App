import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

/** Couches que chaque dossier a le droit d'importer, en plus de lui-même. */
const ALLOWED: Record<string, string[]> = {
  domain: [],
  adapters: ["domain", "workers"],
  workers: ["domain"],
  i18n: [],
  ui: ["app", "domain", "adapters", "i18n"],
  app: ["ui", "domain", "adapters", "i18n"],
};

test("chaque couche n'importe que ce qui lui est permis", () => {
  const forbidden: string[] = [];
  for (const [layer, allowed] of Object.entries(ALLOWED)) {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => file.startsWith(`${layer}/`) && /\.tsx?$/.test(file));
    for (const file of files) {
      const code = readFileSync(`src/${file}`, "utf8");
      for (const [, target] of code.matchAll(/["'](\.\.?\/[^"']+)["']/g)) {
        const layerTarget = new URL(target ?? "", `file:///${file}`).pathname.split("/")[1] ?? "";
        if (layerTarget !== layer && !allowed.includes(layerTarget))
          forbidden.push(`${file} → ${target}`);
      }
      if (layer === "domain" && /\bfrom ["'][^."']/.test(code))
        forbidden.push(`${file} → bibliothèque externe`);
    }
  }
  expect(forbidden).toEqual([]);
});
