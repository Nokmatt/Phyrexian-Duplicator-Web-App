import { useEffect, useRef, useState } from "react";
import { toCardImage } from "../adapters/card-back.ts";
import type { FaceImage } from "./FaceSlot.tsx";

/** Le même emplacement reçoit une image choisie, déposée ou remplacée. */
export function useFace() {
  const [image, setImage] = useState<FaceImage | null>(null);
  /** Le fichier choisi, avant tout recadrage : c'est lui qu'on redresse. */
  const [source, setSource] = useState<Blob | null>(null);
  const url = image?.url;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  /** La dernière image demandée, même encore en lecture : enregistrer tout de suite l'attend. */
  const latest = useRef<Promise<Blob | null>>(Promise.resolve(null));
  const show = (blob: Blob) => {
    latest.current = Promise.resolve(blob);
    setImage({ blob, url: URL.createObjectURL(blob) });
  };
  const choose = async (file: Blob) => {
    const before = latest.current;
    const converted = toCardImage(file);
    const mine = converted.catch(() => before);
    latest.current = mine;
    const blob = await converted;
    // Une autre image choisie entre-temps garde la place.
    if (latest.current !== mine) return;
    show(blob);
    setSource(file);
  };
  const clear = () => {
    latest.current = Promise.resolve(null);
    setImage(null);
  };
  return { image, source, choose, show, clear, read: () => latest.current };
}
