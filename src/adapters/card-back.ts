import { openDB } from "idb";
import * as v from "valibot";
import { CARD } from "../domain/sheet.ts";
import { StoredImage, storeImages } from "./stored-images.ts";

/** À part du deck : effacer l'un ne touche pas l'autre. */
const DB_NAME = "phyrexian-foundry-back";
const STORE = "back";
const KEY = "current";
const MAX_BYTES = 20_000_000;
/** 600 DPI : au-delà, une imprimante ne montre rien de plus. */
const MAX_WIDTH = 1500;
/** Sans effet sur un PNG. */
const JPEG_QUALITY = 0.95;

const open = () => openDB(DB_NAME, 1, { upgrade: (db) => void db.createObjectStore(STORE) });

/** La plus grande partie centrale au format d'une carte. */
export function centerCrop(width: number, height: number) {
  const cropWidth = Math.min(width, (height * CARD.width) / CARD.height);
  const cropHeight = (cropWidth * CARD.height) / CARD.width;
  return {
    x: (width - cropWidth) / 2,
    y: (height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
  };
}

/** Une image droite, au format d'une carte. Échoue si le fichier n'est pas une image lisible. */
export async function toCardBack(
  file: Blob,
  type: "image/png" | "image/jpeg" = "image/png",
): Promise<Blob> {
  if (file.size > MAX_BYTES) throw new Error("Image trop lourde");
  // Le navigateur applique ici l'orientation notée par l'appareil photo.
  const image = await createImageBitmap(file);
  const crop = centerCrop(image.width, image.height);
  const width = Math.max(1, Math.round(Math.min(crop.width, MAX_WIDTH)));
  const canvas = new OffscreenCanvas(width, Math.round((width * CARD.height) / CARD.width));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Dessin impossible");
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  image.close();
  return canvas.convertToBlob({ type, quality: JPEG_QUALITY });
}

/** Une face de carte. Une photo reste en JPEG : en PNG, elle pèserait cinq fois plus, sans gain. */
export const toCardImage = (file: Blob): Promise<Blob> =>
  toCardBack(file, file.type === "image/png" ? "image/png" : "image/jpeg");

export async function readCardBack(): Promise<Blob | null> {
  const db = await open();
  const stored: unknown = await db.get(STORE, KEY);
  db.close();
  const parsed = v.safeParse(StoredImage, stored);
  return parsed.success ? parsed.output : null;
}

/** `null` retire l'image gardée. */
export async function writeCardBack(back: Blob | null): Promise<void> {
  const db = await open();
  try {
    await (back ? storeImages(back, (value) => db.put(STORE, value, KEY)) : db.delete(STORE, KEY));
  } finally {
    db.close();
  }
}
