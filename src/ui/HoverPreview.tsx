import { useEffect, useRef, useState } from "react";
import styles from "./HoverPreview.module.css";

/** Le temps de traverser une rangée sans que tout clignote. */
const DELAY_MS = 90;
/** L'écart avec le curseur, et avec le bord de l'écran. */
const GAP = 18;
const EDGE = 8;

type Shown = { url: string; ratio: number };

/** Scryfall garde la même image en plus grand ; les autres sources n'ont que la leur. */
const larger = (url: string) =>
  url.startsWith("https://cards.scryfall.io/")
    ? url.replace(/\/(?:small|normal)\//, "/large/")
    : url;

/** L'image sous la souris, si rien d'autre que ses propres boutons ne la couvre. */
function pictureAt(x: number, y: number): HTMLImageElement | null {
  const stack = document.elementsFromPoint(x, y);
  const picture = stack.find(
    (each) => each instanceof HTMLImageElement && "preview" in each.dataset,
  );
  if (!(picture instanceof HTMLImageElement)) return null;
  const top = stack[0];
  return top && picture.parentElement?.contains(top) ? picture : null;
}

/** Une carte survolée à la souris se voit en grand près du curseur, et disparaît dès qu'il la quitte. */
export default function HoverPreview() {
  const box = useRef<HTMLDivElement>(null);
  const placeRef = useRef<() => void>(() => {});
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    let over: HTMLImageElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const spot = { x: 0, y: 0 };
    const place = () => {
      const element = box.current;
      if (!element) return;
      const { width, height } = element.getBoundingClientRect();
      const right = spot.x + GAP;
      const isRight = right + width + EDGE <= innerWidth || spot.x < innerWidth / 2;
      const left = isRight ? right : spot.x - GAP - width;
      const top = spot.y - height - GAP;
      const clamp = (value: number, room: number) => Math.max(EDGE, Math.min(value, room - EDGE));
      element.style.left = `${clamp(left, innerWidth - width)}px`;
      element.style.top = `${clamp(top < EDGE ? spot.y - height / 2 : top, innerHeight - height)}px`;
    };
    const hide = () => {
      clearTimeout(timer);
      over = null;
      setShown(null);
    };
    const onMove = ({ pointerType, buttons, clientX: x, clientY: y }: PointerEvent) => {
      if (pointerType !== "mouse" || buttons > 0) return;
      spot.x = x;
      spot.y = y;
      const picture = pictureAt(x, y);
      if (picture === over) return place();
      hide();
      if (!picture) return;
      over = picture;
      timer = setTimeout(() => {
        const url = picture.currentSrc || picture.src;
        if (!picture.isConnected || !picture.naturalWidth) return;
        setShown({ url, ratio: picture.naturalWidth / picture.naturalHeight });
      }, DELAY_MS);
    };
    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener("pointermove", onMove, { signal });
    for (const type of ["pointerdown", "keydown", "wheel", "scroll"])
      document.addEventListener(type, hide, { signal, capture: true, passive: true });
    document.documentElement.addEventListener("pointerleave", hide, { signal });
    window.addEventListener("blur", hide, { signal });
    window.addEventListener("resize", place, { signal });
    placeRef.current = place;
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const element = box.current;
    if (!shown || !element) return;
    // Au-dessus d'une fenêtre ouverte : elle a son propre étage, et l'aperçu passe devant.
    element.showPopover?.();
    placeRef.current();
  }, [shown]);

  if (!shown) return null;
  return (
    <div
      aria-hidden="true"
      className={styles.preview}
      data-wide={shown.ratio > 1 || undefined}
      key={shown.url}
      popover="manual"
      ref={box}
      style={{ aspectRatio: shown.ratio }}
    >
      {/* L'image déjà reçue d'abord, la plus nette par-dessus dès qu'elle arrive. */}
      <img alt="" src={shown.url} />
      {larger(shown.url) !== shown.url && <img alt="" src={larger(shown.url)} />}
    </div>
  );
}
