/**
 * L'aide qui lit Gatherer et les decks à la place du navigateur.
 * Servie avec le site, elle est à la même adresse. Sinon `VITE_AIDE_URL` donne la sienne, à la construction.
 */
const AIDE_URL: string = import.meta.env.VITE_AIDE_URL ?? "";
export const isAideRemote = AIDE_URL !== "";
export const aidePath = (path: string): string => `${AIDE_URL}/aide/${path}`;
