import { useEffect, useRef, useState } from "react";
import { useTexts } from "../i18n/language.ts";
import { ResizeIcon } from "./icons.tsx";
import styles from "./LargeView.module.css";
import { LoadingBar } from "./LoadingBar.tsx";

type Props = {
  label: string;
  /** L'image finale, telle qu'elle s'imprimera. Dessinée seulement à l'ouverture. */
  draw: () => Promise<Blob>;
};

/** La carte en grand, à la taille de l'écran. Un clic n'importe où la referme. */
export function LargeView({ label, draw }: Props) {
  const texts = useTexts().print;
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  const open = async () => {
    setUrl(null);
    setFailed(false);
    dialog.current?.showModal();
    try {
      const image = await draw();
      // Refermée avant la fin du dessin : rien à garder en mémoire.
      if (dialog.current?.open) setUrl(URL.createObjectURL(image));
    } catch {
      setFailed(true);
    }
  };

  return (
    <>
      <button aria-haspopup="dialog" onClick={() => void open()} type="button">
        <ResizeIcon shrink={false} />
        {texts.enlarge}
      </button>
      <dialog
        aria-label={label}
        className={styles.large}
        onClick={() => dialog.current?.close()}
        onClose={() => setUrl(null)}
        onKeyDown={(event) => event.stopPropagation()}
        ref={dialog}
      >
        {url && <img alt={label} height={2100} src={url} width={1500} />}
        {!url && !failed && <LoadingBar label={label} />}
        {failed && <p role="alert">{texts.enlargeFailed}</p>}
        <button type="button">{texts.close}</button>
      </dialog>
    </>
  );
}
