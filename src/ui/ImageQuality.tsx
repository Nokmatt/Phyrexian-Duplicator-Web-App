import { type ReactNode, useEffect, useRef, useState } from "react";
import { imageSize } from "../adapters/image-size.ts";
import type { CardFace } from "../domain/card.ts";
import { type ImageSize, LOW_DPI, printDpi, worstSize } from "../domain/resolution.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./ImageQuality.module.css";

type Props = {
  faces: CardFace[];
  id?: string;
  /** Ligne posée au-dessus de la taille, comme l'édition d'une carte du deck. */
  children?: ReactNode;
};

/** Taille de l'image, puis netteté à l'impression dans une pastille. Mesurée quand elle devient visible. */
export function ImageQuality({ faces, id, children }: Props) {
  const texts = useTexts().duplicator.quality;
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<ImageSize | null | undefined>(undefined);
  const urls = faces.map((face) => face.originalUrl).join("\n");

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let active = true;
    setSize(undefined);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        Promise.all(urls.split("\n").map(imageSize))
          .then((sizes) => active && setSize(worstSize(sizes)))
          .catch(() => active && setSize(null));
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [urls]);

  const dpi = size ? printDpi(size) : undefined;
  const low = dpi !== undefined && dpi < LOW_DPI;

  return (
    <span className={styles.quality} id={id} ref={ref}>
      <span className={styles.text}>
        {children}
        <span className={styles.size}>{size ? texts.size(size.width, size.height) : "\u00a0"}</span>
      </span>
      <span
        className={styles.pill}
        data-level={dpi === undefined ? "unknown" : low ? "low" : "good"}
        title={low ? texts.low : undefined}
      >
        {low && <span aria-hidden="true">!</span>}
        {dpi === undefined ? (size === null ? texts.unknown : texts.pending) : texts.dpi(dpi)}
        {low && <span className={styles.srOnly}>{texts.low}</span>}
      </span>
    </span>
  );
}
