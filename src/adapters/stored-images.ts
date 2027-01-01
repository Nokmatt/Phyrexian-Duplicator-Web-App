import * as v from "valibot";

/**
 * Une image relue du stockage. Safari en navigation privée refuse d'y mettre un `Blob` : ses octets
 * y sont alors rangés. Ailleurs le `Blob` reste : le navigateur le garde sur le disque, pas en mémoire.
 */
export const StoredImage = v.union([
  v.instance(Blob),
  v.pipe(
    v.object({ bytes: v.instance(ArrayBuffer), type: v.string() }),
    v.transform(({ bytes, type }) => new Blob([bytes], { type })),
  ),
]);

const pack = async (value: unknown): Promise<unknown> => {
  if (value instanceof Blob) return { bytes: await value.arrayBuffer(), type: value.type };
  return Array.isArray(value) ? Promise.all(value.map(pack)) : value;
};

/** Les images sont au premier niveau de ce qui s'enregistre, ou dans une liste. */
const packAll = async (value: object): Promise<unknown> =>
  value instanceof Blob
    ? pack(value)
    : Object.fromEntries(
        await Promise.all(
          Object.entries(value).map(async ([key, each]) => [key, await pack(each)] as const),
        ),
      );

/** Enregistre tel quel, ou les octets des images si le navigateur refuse. Sans place, rien à tenter. */
export async function storeImages<T>(
  value: object,
  store: (value: unknown) => Promise<T>,
): Promise<T> {
  try {
    return await store(value);
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") throw error;
    return store(await packAll(value));
  }
}

/**
 * Une copie en mémoire. Dans Firefox, une image relue reste liée au stockage : la ranger ailleurs
 * après que son enregistrement a été remplacé échoue parfois, et elle ne se lit plus.
 */
export async function detachImage(image: Blob): Promise<Blob> {
  try {
    return new Blob([await image.arrayBuffer()], { type: image.type });
  } catch {
    return image;
  }
}
