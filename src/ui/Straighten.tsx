import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { findCorners, straighten } from "../adapters/straighten.ts";
import {
  type Corners,
  INSET_CORNERS,
  isUsable,
  moveCorner,
  type Point,
} from "../domain/perspective.ts";
import { useTexts } from "../i18n/language.ts";
import { ActionIcon } from "./icons.tsx";
import styles from "./Straighten.module.css";

const STEP = 0.005;
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -STEP, y: 0 },
  ArrowRight: { x: STEP, y: 0 },
  ArrowUp: { x: 0, y: -STEP },
  ArrowDown: { x: 0, y: STEP },
};

type Props = {
  photo: Blob;
  onDone: (straight: Blob) => void;
  onCancel: () => void;
  onFail: () => void;
};

/** Quatre poignées sur les coins de la carte photographiée, puis la carte remise à plat. */
export function Straighten({ photo, onDone, onCancel, onFail }: Props) {
  const texts = useTexts().incubator.straighten;
  const [url, setUrl] = useState<string>();
  const [corners, setCorners] = useState<Corners>(INSET_CORNERS);
  const [isBusy, setBusy] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const shown = URL.createObjectURL(photo);
    setUrl(shown);
    let active = true;
    findCorners(photo).then(
      (found) => active && setCorners(found),
      () => {},
    );
    first.current?.focus();
    return () => {
      active = false;
      URL.revokeObjectURL(shown);
    };
  }, [photo]);

  const drag = (index: number) => (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !area.current) return;
    const box = area.current.getBoundingClientRect();
    const point = {
      x: (event.clientX - box.left) / box.width,
      y: (event.clientY - box.top) / box.height,
    };
    setCorners((now) => moveCorner(now, index, point));
  };
  const nudge = (index: number) => (event: KeyboardEvent) => {
    const by = ARROWS[event.key];
    if (!by) return;
    event.preventDefault();
    const far = event.shiftKey ? 5 : 1;
    setCorners((now) => {
      const { x, y } = now[index] as Point;
      return moveCorner(now, index, { x: x + by.x * far, y: y + by.y * far });
    });
  };
  const apply = async () => {
    setBusy(true);
    try {
      onDone(await straighten(photo, corners));
    } catch {
      onFail();
    } finally {
      setBusy(false);
    }
  };
  const canApply = isUsable(corners);

  return (
    <section aria-label={texts.title} className={styles.panel}>
      <p>{texts.hint}</p>
      <div className={styles.area} ref={area}>
        {url && <img alt={texts.photo} src={url} />}
        <svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 1 1">
          <polygon
            data-wrong={!canApply || undefined}
            points={corners.map(({ x, y }) => `${x},${y}`).join(" ")}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {corners.map(({ x, y }, index) => (
          <button
            aria-label={texts.corners[index]}
            className={styles.handle}
            key={index}
            onKeyDown={nudge(index)}
            onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={drag(index)}
            ref={index === 0 ? first : undefined}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            type="button"
          />
        ))}
      </div>
      {!canApply && <p role="alert">{texts.crossed}</p>}
      <div className={styles.actions}>
        <button disabled={isBusy || !canApply} onClick={() => void apply()} type="button">
          <ActionIcon action="fullArt" />
          {texts.apply}
        </button>
        <button onClick={onCancel} type="button">
          {texts.cancel}
        </button>
      </div>
    </section>
  );
}
