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
  editions?: { set: string; setName: string; number: string }[];
  alternate?: string[];
};

/** Cherche un artiste, une extension ou son code. */
export function searchArts(arts: readonly CardArt[], query: string): CardArt[] {
  const wanted = fold(query);
  return arts.filter(
    ({ artist, set, setName, editions }) =>
      editions?.some((e) => fold(e.setName).includes(wanted) || fold(e.set) === wanted) ||
      fold(artist).includes(wanted) ||
      fold(setName).includes(wanted) ||
      fold(set) === wanted,
  );
}
