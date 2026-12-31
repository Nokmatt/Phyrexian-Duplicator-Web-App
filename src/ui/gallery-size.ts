import { type PointerEvent, useState } from "react";

/** Taille de la galerie choisie par la personne, en pixels. Rien : la taille de départ. */
type GallerySize = {
  maximized: boolean;
  width?: number;
  height?: number;
  /** Largeur du côté de la grande carte. */
  split?: number;
};

const MIN_WIDTH = 640;
const MIN_HEIGHT = 420;
const MIN_SPLIT = 200;
/** Part de la fenêtre que la grande carte ne dépasse pas : les éditions restent utilisables. */
const MAX_SPLIT_PART = 0.65;

/** Gardée d'une carte à l'autre, jusqu'à la fermeture de la page. */
let kept: GallerySize = { maximized: false };

const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.min(Math.max(value, min), Math.max(min, max)));

/** Suit le pointeur jusqu'à ce qu'il soit relâché, même hors de la poignée. */
function drag(event: PointerEvent<HTMLElement>, onMove: (dx: number, dy: number) => void) {
  if (event.button !== 0) return;
  const handle = event.currentTarget;
  const { clientX, clientY, pointerId } = event;
  handle.setPointerCapture(pointerId);
  const move = (next: globalThis.PointerEvent) =>
    onMove(next.clientX - clientX, next.clientY - clientY);
  handle.addEventListener("pointermove", move);
  handle.addEventListener(
    "lostpointercapture",
    () => handle.removeEventListener("pointermove", move),
    {
      once: true,
    },
  );
}

export function useGallerySize() {
  const [size, setSize] = useState(kept);
  const change = (next: Partial<GallerySize>) => {
    kept = { ...kept, ...next };
    setSize(kept);
  };

  const setSplit = (dialog: HTMLElement, split: number) =>
    change({ split: clamp(split, MIN_SPLIT, dialog.clientWidth * MAX_SPLIT_PART) });

  return {
    size,
    toggleMaximized: () => change({ maximized: !size.maximized }),
    /** La fenêtre est centrée : elle grandit des deux côtés à la fois. */
    startResize: (event: PointerEvent<HTMLElement>, dialog: HTMLElement) => {
      const { width, height } = dialog.getBoundingClientRect();
      drag(event, (dx, dy) =>
        change({
          maximized: false,
          width: clamp(width + 2 * dx, MIN_WIDTH, window.innerWidth),
          height: clamp(height + 2 * dy, MIN_HEIGHT, window.innerHeight),
        }),
      );
    },
    startSplit: (event: PointerEvent<HTMLElement>, dialog: HTMLElement, current: number) =>
      drag(event, (dx) => setSplit(dialog, current + dx)),
    setSplit,
  };
}
