const PNG_START = [0x89, 0x50, 0x4e, 0x47];
/** Aucune différence visible sur une carte imprimée, pour un fichier bien plus petit. */
const QUALITY = 0.93;

export const isPng = (bytes: Uint8Array) =>
  PNG_START.every((value, index) => bytes[index] === value);

/** Un PNG devient un JPEG de même définition, sur fond blanc. Un JPEG reste tel quel. */
export async function lighten(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isPng(bytes)) return bytes;
  const image = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  if (!context) return bytes;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);
  image.close();
  const light = await canvas.convertToBlob({ type: "image/jpeg", quality: QUALITY });
  return new Uint8Array(await light.arrayBuffer());
}
