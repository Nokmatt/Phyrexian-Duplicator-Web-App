import { useRef, useState } from "react";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { ImageQuality } from "./ImageQuality.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";

export type FaceImage = { blob: Blob; url: string };

type Props = {
  label: string;
  image: FaceImage | null;
  onChoose: (file: Blob) => Promise<void>;
  onStraighten: () => void;
};

/** L'emplacement d'une face, au format d'une carte : un clic ou un dépôt y met une image. */
export function FaceSlot({ label, image, onChoose, onStraighten }: Props) {
  const texts = useIncubatorTexts();
  const file = useRef<HTMLInputElement>(null);
  const [isDragging, setDragging] = useState(false);
  return (
    <div className={styles.face}>
      <button
        aria-label={image ? texts.change(label) : undefined}
        className={styles.slot}
        data-dragging={isDragging || undefined}
        onClick={() => file.current?.click()}
        onDragLeave={() => setDragging(false)}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDrop={(event) => {
          setDragging(false);
          const dropped = event.dataTransfer.files[0];
          if (!dropped) return;
          event.preventDefault();
          void onChoose(dropped);
        }}
        type="button"
      >
        {image ? (
          <img alt="" src={image.url} />
        ) : (
          <>
            <ActionIcon action="fullArt" />
            <span>{label}</span>
            <small>{texts.drop}</small>
          </>
        )}
      </button>
      {image && (
        <>
          <ImageQuality faces={[{ name: label, previewUrl: image.url, originalUrl: image.url }]} />
          <button onClick={onStraighten} type="button">
            <ActionIcon action="highRes" />
            {texts.straighten.open}
          </button>
        </>
      )}
      <input
        accept="image/png,image/jpeg,image/webp"
        aria-label={texts.choose(label)}
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) void onChoose(chosen);
        }}
        ref={file}
        type="file"
      />
    </div>
  );
}
