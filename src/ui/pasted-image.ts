import { useEffect, useRef } from "react";

/** Une image collée n'importe où sur la page. Un texte collé reste au champ qui le reçoit. */
export function usePastedImage(onImage: (image: File) => void) {
  const latest = useRef(onImage);
  latest.current = onImage;
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const { clipboardData } = event;
      const image = [...(clipboardData?.files ?? [])].find(({ type }) => type.startsWith("image/"));
      // Un traitement de texte joint une image à ce qu'il copie : dans un champ, le texte passe devant.
      const isTyping =
        event.target instanceof HTMLElement && event.target.matches("input, textarea");
      if (!image || (isTyping && clipboardData?.types.includes("text/plain"))) return;
      event.preventDefault();
      latest.current(image);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);
}
