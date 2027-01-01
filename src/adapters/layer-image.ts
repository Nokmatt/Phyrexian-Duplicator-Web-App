import { LAYER_LIMITS } from "../domain/layers.ts";

const MAX_FILE_BYTES = 20_000_000;
/** Assez pour couvrir la carte entière à 600 DPI. */
const MAX_SIDE = 1500;

/** Une image à poser sur la carte, allégée mais avec sa transparence. */
export async function readLayerImage(file: Blob): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new Error("Image trop lourde");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // Un navigateur qui n'écrit pas le WebP rend un PNG : la transparence reste dans les deux cas.
  const image = canvas.toDataURL("image/webp", 0.92);
  if (image.length > LAYER_LIMITS.image) throw new Error("Image trop lourde");
  return image;
}
