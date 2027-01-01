/** Une carte réduite à quelques points de couleur : assez pour reconnaître son tirage. */
export const SIGNATURE = { width: 16, height: 22 } as const;

/** Les couleurs, sans la clarté ni le contraste propres à chaque scan. */
export function signatureOf(pixels: ArrayLike<number>): number[] {
  const values: number[] = [];
  for (let index = 0; index < pixels.length; index += 1)
    if (index % 4 !== 3) values.push(pixels[index] ?? 0);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const spread = Math.sqrt(
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length,
  );
  return values.map((value) => (spread > 0 ? (value - mean) / spread : 0));
}

/** 0 : la même image. Vers 2 : rien en commun. */
export const distance = (one: readonly number[], other: readonly number[]): number =>
  one.reduce((sum, value, index) => sum + (value - (other[index] ?? 0)) ** 2, 0) /
  Math.max(1, one.length);

/** Au-delà, rien ne dit que c'est le bon tirage : sur de vrais scans, le bon reste sous 0,4. */
export const SURE_DISTANCE = 0.45;
