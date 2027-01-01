import { useRef, useState } from "react";
import { useShownUrl } from "../app/creations-store.ts";
import { CARD, PAGE, type PrintPage, type Segment } from "../domain/sheet.ts";
import { useTexts } from "../i18n/language.ts";
import { ResizeIcon } from "./icons.tsx";
import styles from "./PrintOptions.module.css";

/** Épaisseur minimale à l'écran : la feuille réduite ne doit pas effacer les traits. */
const VISIBLE = 0.8;

/** Même plan que le PDF, dessiné avec les images d'aperçu. L'origine du PDF est en bas. */
export function SheetPreview({ pages }: { pages: PrintPage[] }) {
  const texts = useTexts().print;
  const shownUrl = useShownUrl();
  const [asked, setAsked] = useState(0);
  const [isOpen, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const index = Math.min(asked, pages.length - 1);
  const page = pages[index];
  if (!page) return null;
  const line = ({ x1, y1, x2, y2 }: Segment, width: number, gray = 0) => (
    <line
      key={`${x1} ${y1} ${x2} ${y2}`}
      stroke={`rgb(${gray * 100}% ${gray * 100}% ${gray * 100}%)`}
      strokeWidth={Math.max(width, VISIBLE)}
      x1={x1}
      x2={x2}
      y1={PAGE.height - y1}
      y2={PAGE.height - y2}
    />
  );
  const sheet = (
    <svg aria-label={texts.preview} role="img" viewBox={`0 0 ${PAGE.width} ${PAGE.height}`}>
      <rect fill="#fff" height={PAGE.height} width={PAGE.width} />
      {page.placements.map(({ previewUrl, x, y }) => (
        <image
          height={CARD.height}
          href={shownUrl(previewUrl)}
          key={`${x} ${y}`}
          preserveAspectRatio="none"
          width={CARD.width}
          x={x}
          y={PAGE.height - y - CARD.height}
        />
      ))}
      {page.marks?.segments.map((mark) => line(mark, page.marks?.width ?? 0, page.marks?.gray))}
      {page.ruler && (
        <>
          {line(page.ruler, 0.5)}
          <text
            fontSize="7"
            x={(page.ruler.x1 + page.ruler.x2) / 2 - 9}
            y={PAGE.height - page.ruler.y1 - 3}
          >
            50 mm
          </text>
        </>
      )}
    </svg>
  );
  const pager = (
    <div className={styles.pager}>
      <button
        aria-label={texts.previous}
        disabled={index === 0}
        onClick={() => setAsked(index - 1)}
        type="button"
      >
        ‹
      </button>
      <span aria-live="polite">{texts.page(index + 1, pages.length)}</span>
      <button
        aria-label={texts.next}
        disabled={index === pages.length - 1}
        onClick={() => setAsked(index + 1)}
        type="button"
      >
        ›
      </button>
    </div>
  );
  const turn = (step: number) => setAsked(Math.min(Math.max(index + step, 0), pages.length - 1));
  return (
    <div className={styles.preview}>
      <div className={styles.sheet}>
        {sheet}
        <button
          aria-haspopup="dialog"
          aria-label={texts.enlarge}
          className={styles.zoom}
          onClick={() => dialog.current?.showModal()}
          title={texts.enlarge}
          type="button"
        >
          <ResizeIcon shrink={false} />
        </button>
      </div>
      {pager}
      <dialog
        aria-label={texts.preview}
        className={styles.large}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
        onClose={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") turn(-1);
          if (event.key === "ArrowRight") turn(1);
        }}
        onToggle={(event) => setOpen(event.newState === "open")}
        ref={dialog}
      >
        {isOpen && (
          <div className={styles.largeBody}>
            {sheet}
            <div className={styles.largeBar}>
              {pager}
              <button onClick={() => dialog.current?.close()} type="button">
                {texts.close}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
