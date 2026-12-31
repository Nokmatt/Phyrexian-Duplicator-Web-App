import { expect, it } from "vitest";
import { centerCrop, toCardBack } from "../src/adapters/card-back.ts";
import { CARD_BACK, MASSICOT, planPages } from "../src/domain/sheet.ts";

const duplex = { ...MASSICOT, duplex: true };
const face = (name: string) => ({ originalUrl: `${name}.png`, previewUrl: `${name}.jpg` });

it("Dos E1 : seules les cartes à une face reçoivent le dos choisi", () => {
  const entries = [
    { quantity: 1, faces: [face("a")] },
    { quantity: 1, faces: [face("b"), face("c")] },
  ];
  const mine = { imageUrl: "blob:mine", previewUrl: "blob:mine" };
  const backs = (back?: typeof mine) =>
    planPages(entries, duplex, back)[1]?.placements.map(({ imageUrl }) => imageUrl);
  expect(backs(mine)).toEqual(["blob:mine", "c.png"]);
  expect(backs()).toEqual([CARD_BACK.imageUrl, "c.png"]);
});

it("Dos E2 : l'image est recadrée au centre, sans être déformée", () => {
  expect(centerCrop(180, 252)).toEqual({ x: 0, y: 0, width: 180, height: 252 });
  expect(centerCrop(1000, 252)).toEqual({ x: 410, y: 0, width: 180, height: 252 });
  expect(centerCrop(180, 1000)).toEqual({ x: 0, y: 374, width: 180, height: 252 });
});

it("Dos E2 : un fichier trop lourd est refusé avant d'être ouvert", async () => {
  await expect(toCardBack({ size: 20_000_001 } as Blob)).rejects.toThrow("trop lourde");
});
