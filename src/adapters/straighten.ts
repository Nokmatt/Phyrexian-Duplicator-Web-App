import { findCard } from "../domain/find-card.ts";
import { type Corners, INSET_CORNERS, squareTo, straightSize } from "../domain/perspective.ts";

/** Au-delà, une photo de téléphone n'apporte plus rien à 600 DPI. */
const MAX_SIDE = 4000;
const GUESS_SIDE = 240;

function read(image: ImageBitmap, maxSide: number): ImageData {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Dessin impossible");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

/** Les coins proposés pour cette photo. */
export async function findCorners(photo: Blob): Promise<Corners> {
  const image = await createImageBitmap(photo);
  const small = read(image, GUESS_SIDE);
  image.close();
  return findCard(small) ?? INSET_CORNERS;
}

/** La carte trouvée sur une photo, remise à plat. `null` : aucun bord de carte en vue. */
export async function flatten(photo: Blob): Promise<Blob | null> {
  const corners = await findCorners(photo);
  return corners === INSET_CORNERS ? null : straighten(photo, corners);
}

/** La carte vue de face, au format d'une carte. */
export async function straighten(photo: Blob, corners: Corners): Promise<Blob> {
  const image = await createImageBitmap(photo);
  const source = read(image, MAX_SIDE);
  image.close();
  const { width, height } = straightSize(corners, source);
  const output = new ImageData(width, height);
  const from = squareTo(corners);
  const { data } = source;
  const out = output.data;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const point = from((x + 0.5) / width, (y + 0.5) / height);
      const sx = Math.min(source.width - 1.001, Math.max(0, point.x * source.width - 0.5));
      const sy = Math.min(source.height - 1.001, Math.max(0, point.y * source.height - 0.5));
      const left = Math.floor(sx);
      const top = Math.floor(sy);
      const fx = sx - left;
      const fy = sy - top;
      const near = (top * source.width + left) * 4;
      const below = near + source.width * 4;
      const index = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const upper = (data[near + c] ?? 0) * (1 - fx) + (data[near + 4 + c] ?? 0) * fx;
        const lower = (data[below + c] ?? 0) * (1 - fx) + (data[below + 4 + c] ?? 0) * fx;
        out[index + c] = upper * (1 - fy) + lower * fy;
      }
      out[index + 3] = 255;
    }
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")?.putImageData(output, 0, 0);
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.95 });
}
