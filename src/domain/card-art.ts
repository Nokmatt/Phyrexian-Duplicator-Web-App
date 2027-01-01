import { fold } from "./printing.ts";

/** Une illustration officielle, sans le cadre de la carte. */
export type CardArt = {
  id: string;
  artist: string;
  /** En majuscules, comme « LTR ». */
  set: string;
  setName: string;
  number: string;
  releasedAt: string;
  url: string;
  isSharp: boolean;
};

/** Cherche un artiste, une extension ou son code. */
export function searchArts(arts: readonly CardArt[], query: string): CardArt[] {
  const wanted = fold(query);
  return arts.filter(
    ({ artist, set, setName }) =>
      fold(artist).includes(wanted) || fold(setName).includes(wanted) || fold(set) === wanted,
  );
}
