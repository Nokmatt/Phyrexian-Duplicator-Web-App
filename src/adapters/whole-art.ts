import { BORDERLESS, type Box, SCENE_BOXES, SCENE_SIZE } from "../domain/scene.ts";

/** Ce que le flou efface : des lettres, pas les couleurs. */
const BLUR = 14;
/** Le filet des bandeaux dépasse un peu de leur boîte. */
const EDGE = 18;

/**
 * L'illustration entière d'une carte sans bord, prise sur son image : Scryfall n'en donne sinon qu'un
 * morceau. Sous le nom et sous les textes, rien de la carte d'origine ne reste : l'illustration s'y
 * prolonge en flou, et nos propres bandeaux se posent dessus.
 */
export async function wholeArt(card: Blob): Promise<Blob | null> {
  const image = await createImageBitmap(card);
  const scale = image.width / SCENE_SIZE.width;
  const sheet = document.createElement("canvas");
  sheet.width = image.width;
  sheet.height = Math.round(BORDERLESS.height * scale);
  const pen = sheet.getContext("2d");
  if (!pen) return null;
  pen.imageSmoothingQuality = "high";
  // Les coins ronds de la carte sont vides : l'image, un peu agrandie, les remplit.
  const more = 0.06;
  const grown = [image.width * (1 + 2 * more), image.height * (1 + 2 * more)] as const;
  pen.drawImage(image, -image.width * more, -image.height * more, ...grown);
  pen.drawImage(image, 0, 0);

  /** Le reflet flou de l'illustration, de l'autre côté de la ligne `axis`. */
  const cover = ({ x, y, width, height }: Box, axis: number) => {
    const small = document.createElement("canvas");
    small.width = Math.max(1, Math.round((width * scale) / BLUR));
    small.height = Math.max(1, Math.round((height * scale) / BLUR));
    const soft = small.getContext("2d");
    if (!soft) return;
    soft.imageSmoothingQuality = "high";
    const from = [x, 2 * axis - y - height, width, height].map((each) => each * scale);
    const [sx = 0, sy = 0, sw = 0, sh = 0] = from;
    soft.drawImage(image, sx, sy, sw, sh, 0, 0, small.width, small.height);
    pen.save();
    pen.translate(x * scale, (y + height) * scale);
    pen.scale(1, -1);
    pen.drawImage(small, 0, 0, width * scale, height * scale);
    pen.restore();
  };
  const around = ({ x, y, width, height }: Box, edge = EDGE): Box => ({
    x: x - edge,
    y: y - edge,
    width: width + 2 * edge,
    height: height + 2 * edge,
  });
  const { name, type, text, stats } = SCENE_BOXES;
  cover(around(name), name.y + name.height + EDGE);
  // Le cartouche couvre déjà celui d'origine : au-delà, le reflet ferait un carré clair.
  for (const wide of [around(type), around(text), around(stats, 0)]) {
    cover({ ...wide, height: Math.min(wide.height, BORDERLESS.height - wide.y) }, type.y - EDGE);
  }
  image.close();
  return new Promise((resolve) => sheet.toBlob(resolve, "image/png"));
}
