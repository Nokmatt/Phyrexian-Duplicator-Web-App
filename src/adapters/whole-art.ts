import { type Box, isExtended, isSideways, type sceneBoxes, sheetSize } from "../domain/scene.ts";

/** Ce que le flou efface : des lettres, pas les couleurs. */
const BLUR = 14;
/** Le filet des bandeaux dépasse un peu de leur boîte. */
const EDGE = 18;

/** L'image de la carte, tournée d'un quart pour une bataille : on la lit couchée. */
async function readUpright(card: Blob, isTurned: boolean): Promise<ImageBitmap> {
  const image = await createImageBitmap(card);
  if (!isTurned) return image;
  const sheet = document.createElement("canvas");
  sheet.width = image.height;
  sheet.height = image.width;
  const pen = sheet.getContext("2d");
  if (!pen) return image;
  pen.translate(image.height, 0);
  pen.rotate(Math.PI / 2);
  pen.drawImage(image, 0, 0);
  image.close();
  return createImageBitmap(sheet);
}

/**
 * L'illustration entière d'une carte sans bord, étendue ou d'un jeton, prise sur son image : Scryfall n'en donne sinon qu'un
 * morceau. Sous le nom et sous les textes, rien de la carte d'origine ne reste : l'illustration s'y
 * prolonge en flou, et nos propres bandeaux se posent dessus.
 */
export async function wholeArt(
  card: Blob,
  { art, name, type, text, stats }: ReturnType<typeof sceneBoxes>,
  second: Box | null,
  scene: Parameters<typeof sheetSize>[0],
): Promise<Blob | null> {
  const size = sheetSize(scene);
  const image = await readUpright(card, size.width > size.height);
  const scale = image.width / size.width;
  const sheet = document.createElement("canvas");
  sheet.width = Math.round(art.width * scale);
  sheet.height = Math.round(art.height * scale);
  const pen = sheet.getContext("2d");
  if (!pen) return null;
  pen.imageSmoothingQuality = "high";
  pen.translate(-art.x * scale, -art.y * scale);
  // Les coins ronds de la carte sont vides : l'image, un peu agrandie, les remplit.
  const more = 0.06;
  const grown = [image.width * (1 + 2 * more), image.height * (1 + 2 * more)] as const;
  pen.drawImage(image, -image.width * more, -image.height * more, ...grown);
  pen.drawImage(image, 0, 0);

  /** Le reflet flou de l'illustration, de l'autre côté de la ligne `axis`. */
  const cover = ({ x, y, width, height }: Box, axis: number, blur = BLUR) => {
    const small = document.createElement("canvas");
    small.width = Math.max(1, Math.round((width * scale) / blur));
    small.height = Math.max(1, Math.round((height * scale) / blur));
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
  if (isExtended(scene)) {
    // Le bandeau du type laisse voir ce qu'il couvre, et une couronne descend sous celui du nom.
    const bottom = name.y + name.height + 36;
    cover({ x: 0, y: art.y, width: art.width, height: bottom - art.y }, bottom, 1);
    const top = type.y - EDGE;
    cover({ x: 0, y: top, width: art.width, height: art.y + art.height - top }, top, 1);
    return done();
  }
  cover(around(name), name.y + name.height + EDGE);
  // Le second nom tient dans un bandeau plus court. Rien ne le recouvre : son reflet reste net.
  if (second) cover(second, second.y + second.height, 1);
  // Le cartouche couvre déjà celui d'origine : au-delà, le reflet ferait un carré clair.
  for (const wide of [
    around(type),
    around(text, isSideways(scene) ? 46 : EDGE),
    around(stats, 0),
  ]) {
    cover({ ...wide, height: Math.min(wide.height, art.y + art.height - wide.y) }, type.y - EDGE);
  }
  return done();

  function done(): Promise<Blob | null> {
    image.close();
    return new Promise((resolve) => sheet.toBlob(resolve, "image/png"));
  }
}
