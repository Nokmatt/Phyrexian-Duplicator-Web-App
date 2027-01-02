import { type PointerEvent, type RefObject, useRef } from "react";
import { changeLayer, placeLayer } from "../domain/layers.ts";
import {
  changePart,
  isBackground,
  isPart,
  type Placed,
  partStyle,
  placedAt,
} from "../domain/parts.ts";
import { moveArt, SCENE_SIZE, type Scene } from "../domain/scene.ts";
import styles from "./IncubatorPage.module.css";
import { DRAG_PX } from "./LayerList.tsx";

/** L'aperçu se dessine à mi-taille : il reste fluide, et le rendu final repart de la scène. */
const PREVIEW = 0.5;
const share = (value: number, whole: number) => `${(value / whole) * 100}%`;

type Props = {
  canvas: RefObject<HTMLCanvasElement | null>;
  label: string;
  scene: Scene;
  art: ImageBitmap | null;
  placed: readonly Placed[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onDrag: (next: (scene: Scene) => Scene) => void;
  onFinish: () => void;
  /** Un double clic mène au contenu de l'élément. */
  onContent: (id: string) => void;
};

/** La carte : un clic choisit un élément, un glissement le déplace. */
export function CardBoard(props: Props) {
  const { canvas, label, scene, art, placed, selected, onSelect, onDrag, onFinish, onContent } =
    props;
  const drag = useRef<{ id: string; x: number; y: number; isMoving: boolean } | null>(null);
  const mark = placed.find(({ id }) => id === selected);

  const spot = (event: { clientX: number; clientY: number; currentTarget: HTMLCanvasElement }) => {
    const { left, top, width } = event.currentTarget.getBoundingClientRect();
    const scale = SCENE_SIZE.width / width;
    return [(event.clientX - left) * scale, (event.clientY - top) * scale] as const;
  };
  const isFree = (id: string): boolean => {
    if (isPart(id)) return !partStyle(scene, id).isLocked && !isBackground(id);
    return scene.layers.some((layer) => layer.id === id && !layer.isLocked);
  };

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const at = spot(event);
    // Ce qui est déjà choisi se saisit même sous un autre élément. L'illustration, elle, est partout.
    const isHeld = mark && mark.id !== "art" && isFree(mark.id) && placedAt([mark], ...at);
    const id = isHeld ? mark.id : placedAt(placed, ...at);
    if (!id) return;
    // Au doigt, on choisit d'abord, on déplace ensuite : faire défiler la page ne dérange rien.
    const canMove =
      isFree(id) && (event.pointerType === "mouse" || id === selected || id === "art");
    drag.current = canMove
      ? { id, x: event.clientX, y: event.clientY, isMoving: false }
      : { id: "", x: event.clientX, y: event.clientY, isMoving: false };
    if (canMove) event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = drag.current;
    if (!from) return;
    const [x, y] = [event.clientX - from.x, event.clientY - from.y];
    if (!from.isMoving) {
      if (Math.hypot(x, y) < DRAG_PX) return;
      from.isMoving = true;
      if (from.id) onSelect(from.id);
    }
    from.x = event.clientX;
    from.y = event.clientY;
    const scale = SCENE_SIZE.width / event.currentTarget.clientWidth;
    const [dx, dy] = [x * scale, y * scale];
    const { id } = from;
    if (id === "art") {
      if (art) onDrag((side) => ({ ...side, art: moveArt(art, side, dx, dy) }));
    } else if (isPart(id))
      onDrag((side) => {
        const style = partStyle(side, id);
        return changePart(side, id, {
          x: Math.round(style.x + dx),
          y: Math.round(style.y + dy),
        });
      });
    else if (id)
      onDrag((side) => {
        const layer = side.layers.find((each) => each.id === id);
        if (!layer) return side;
        const layers = changeLayer(side.layers, id, placeLayer(layer.x + dx, layer.y + dy));
        return { ...side, layers };
      });
  };
  const end = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = drag.current;
    drag.current = null;
    if (from && !from.isMoving) onSelect(placedAt(placed, ...spot(event)));
    onFinish();
  };

  return (
    <div className={styles.board}>
      <canvas
        aria-label={label}
        className={styles.canvas}
        data-held={(mark && mark.id !== "art" && isFree(mark.id)) || undefined}
        height={SCENE_SIZE.height * PREVIEW}
        onDoubleClick={(event) => {
          const id = placedAt(placed, ...spot(event));
          if (id) onContent(id);
        }}
        onPointerCancel={() => {
          drag.current = null;
          onFinish();
        }}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        ref={canvas}
        role="img"
        width={SCENE_SIZE.width * PREVIEW}
      />
      {mark && (
        <div aria-hidden="true" className={styles.marks}>
          <span
            data-edge={mark.box.width >= SCENE_SIZE.width || undefined}
            data-testid="mark"
            style={{
              left: share(mark.box.x + mark.x, SCENE_SIZE.width),
              top: share(mark.box.y + mark.y, SCENE_SIZE.height),
              width: share(mark.box.width, SCENE_SIZE.width),
              height: share(mark.box.height, SCENE_SIZE.height),
              transform: `rotate(${mark.angle}deg) scale(${mark.scale / 100})`,
            }}
          />
        </div>
      )}
    </div>
  );
}
