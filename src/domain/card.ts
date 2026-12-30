export type CardFace = { name: string; previewUrl: string; originalUrl: string };
export type Card = {
  id: string;
  name: string;
  set: string;
  number: string;
  lang: string;
  faces: CardFace[];
};
