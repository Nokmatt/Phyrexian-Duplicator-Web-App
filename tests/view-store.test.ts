import { expect, it } from "vitest";
import { toView } from "../src/app/view-store.ts";

it("Affichage E4 : une valeur inconnue donne l'affichage de départ", () => {
  expect(toView("rows")).toBe("rows");
  for (const value of [null, "", "tableau", 3]) expect(toView(value)).toBe("normal");
});
