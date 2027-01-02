/** Les couleurs à prendre d'un clic. Toute autre se règle à la main. */
export const SWATCHES = {
  white: "#ffffff",
  silver: "#b9c2cc",
  black: "#16110f",
  brown: "#6b4423",
  gold: "#d4a93c",
  orange: "#f0801f",
  red: "#d3202a",
  pink: "#e667a3",
  violet: "#7d4bc0",
  blue: "#1f74c4",
  cyan: "#54bfe0",
  green: "#0b7a45",
} as const;
export type Swatch = keyof typeof SWATCHES;

/** Un élément posé par la personne au-dessus de la carte. Positions et tailles en pixels à 600 DPI. */
export type Layer = {
  id: string;
  /** Le centre de l'élément. */
  x: number;
  y: number;
  /** Hauteur des lettres, ou largeur de l'image. */
  size: number;
  /** En degrés, dans le sens des aiguilles d'une montre. */
  angle: number;
  /** De 0 à 100. */
  opacity: number;
  isHidden: boolean;
  isLocked: boolean;
} & (
  | {
      kind: "text";
      text: string;
      color: string;
      hasOutline: boolean;
      /** `null` : le ton opposé à celui des lettres. */
      outline: string | null;
      outlineWidth: number | null;
      font: string | null;
    }
  /** L'image voyage dans la description de la carte : fichier, brouillon et PDF la retrouvent. */
  | {
      kind: "image";
      name: string;
      image: string;
      /** La découpe : entière, coins ronds, ou un rond pris au centre. */
      shape: LayerShape;
      isFlipped: boolean;
      /** Une seule teinte pour toute l'image. `null` : ses couleurs. */
      tint: string | null;
    }
);
export const LAYER_SHAPES = ["whole", "rounded", "circle"] as const;
export type LayerShape = (typeof LAYER_SHAPES)[number];
export type LayerOf<Kind extends Layer["kind"]> = Extract<Layer, { kind: Kind }>;

export const MAX_LAYERS = 12;
export const LAYER_LIMITS = { text: 200, name: 80, image: 6_000_000, size: 20_000 } as const;
export const LAYER_SIZES = { text: [30, 600], image: [60, 2200] } as const;
/** Six chiffres : « #e5484d ». Rien d'autre n'entre dans un fichier. */
export const HEX = /^#[0-9a-f]{6}$/;
/** Un nom de police, sans guillemet ni barre : il s'écrit tel quel dans une consigne de dessin. */
export const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .'&+-]{0,59}$/u;

const PLACED = { x: 750, y: 690, angle: 0, opacity: 100, isHidden: false, isLocked: false };
export const textLayer = (id: string, text: string): Layer => ({
  ...PLACED,
  id,
  kind: "text",
  text,
  size: 120,
  color: "#ffffff",
  hasOutline: true,
  outline: null,
  outlineWidth: null,
  font: null,
});
export const imageLayer = (id: string, name: string, image: string): Layer => ({
  ...PLACED,
  id,
  kind: "image",
  name: name.slice(0, LAYER_LIMITS.name),
  image,
  size: 600,
  shape: "whole",
  isFlipped: false,
  tint: null,
});

/** Les réglages de départ. Le contenu reste. */
export const resetLayer = (layer: Layer): Layer =>
  layer.kind === "text"
    ? { ...textLayer(layer.id, layer.text), isLocked: layer.isLocked }
    : { ...imageLayer(layer.id, layer.name, layer.image), isLocked: layer.isLocked };

export const changeLayer = (layers: Layer[], id: string, next: Partial<Layer>): Layer[] =>
  layers.map((layer) => (layer.id === id ? ({ ...layer, ...next } as Layer) : layer));

/** Une copie juste au-dessus, un peu décalée pour qu'elle se voie. */
export function copyLayer(layers: Layer[], id: string, copyId: string): Layer[] {
  return layers.flatMap((layer) =>
    layer.id === id
      ? [layer, { ...layer, id: copyId, isLocked: false, x: layer.x + 60, y: layer.y + 60 }]
      : [layer],
  );
}

/** Le centre reste sur la carte : un élément ne se perd jamais hors de vue. */
export const placeLayer = (x: number, y: number) => ({
  x: Math.round(Math.min(1500, Math.max(0, x))),
  y: Math.round(Math.min(2100, Math.max(0, y))),
});

/** « E5484D », « #e5484d » ou « #e54 » donnent la même écriture. Le reste rend `null`. */
export function readHex(raw: string): string | null {
  const text = raw.trim().toLowerCase().replace(/^#/, "");
  const long = /^[0-9a-f]{3}$/.test(text) ? text.replace(/./g, "$&$&") : text;
  return HEX.test(`#${long}`) ? `#${long}` : null;
}
export const hexToRgb = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
export const rgbToHex = (rgb: readonly number[]) =>
  `#${rgb.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
