import { isCreationUrl } from "../domain/card.ts";

/**
 * Adresses des images déjà lues, pour l'écran et pour le PDF. À part de `creations.ts`, qui se
 * charge seulement quand un deck contient une carte à soi.
 */
const urls = new Map<string, string>();

export const showAs = (url: string, shown: string) => urls.set(url, shown);
export function forget(url: string) {
  const shown = urls.get(url);
  if (shown) URL.revokeObjectURL(shown);
  urls.delete(url);
}

/** L'adresse à donner au navigateur. Absente : la création a été supprimée, ou n'est pas encore lue. */
export const shownUrl = (url: string): string | undefined =>
  isCreationUrl(url) ? urls.get(url) : url;

/** La même, après avoir lu les créations si besoin. */
export async function readableUrl(url: string): Promise<string> {
  if (!isCreationUrl(url)) return url;
  if (!urls.has(url)) await (await import("./creations.ts")).readCreations();
  const shown = urls.get(url);
  if (!shown) throw new Error("Création introuvable");
  return shown;
}
