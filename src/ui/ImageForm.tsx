import { type ReactNode, useEffect, useState } from "react";
import { toCardImage } from "../adapters/card-back.ts";
import { CREATION_TYPES, type CreationType, MAX_CREATION_NAME } from "../domain/creation.ts";
import { useTexts } from "../i18n/language.ts";
import { type FaceImage, FaceSlot } from "./FaceSlot.tsx";
import styles from "./IncubatorPage.module.css";
import type { SaveCard } from "./IncubatorPage.tsx";
import { SaveBar } from "./SaveBar.tsx";
import { Toggle } from "./Toggle.tsx";
import { TypeSelect } from "./TypeSelect.tsx";

/** Le même emplacement reçoit une image choisie, déposée ou remplacée. */
function useFace() {
  const [image, setImage] = useState<FaceImage | null>(null);
  const url = image?.url;
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const choose = async (file: Blob) => {
    const blob = await toCardImage(file);
    setImage({ blob, url: URL.createObjectURL(blob) });
  };
  return { image, choose, clear: () => setImage(null) };
}

type Props = {
  isBusy: boolean;
  /** La carte introuvable dont elle prend la place. */
  target?: string | undefined;
  onSave: SaveCard;
  onFileError: (failed: boolean) => void;
  children: ReactNode;
};

/** Une carte déjà faite ailleurs : une image par face suffit. */
export function ImageForm({ isBusy, target, onSave, onFileError, children }: Props) {
  const texts = useTexts().incubator;
  const [name, setName] = useState(target ?? "");
  const [type, setType] = useState<CreationType>("creatures");
  const [quantity, setQuantity] = useState("1");
  const [isDouble, setDouble] = useState(false);
  const front = useFace();
  const back = useFace();

  const choose = (face: typeof front) => async (file: Blob) => {
    try {
      await face.choose(file);
      onFileError(false);
    } catch {
      onFileError(true);
    }
  };
  const save = async (toDeck: boolean) => {
    const images = [front.image, ...(isDouble ? [back.image] : [])];
    const blobs = images.flatMap((image) => (image ? [image.blob] : []));
    const isSaved = await onSave({
      name,
      typeLine: CREATION_TYPES[type],
      quantity: toDeck ? quantity : null,
      render: blobs.length === images.length ? async () => ({ images: blobs }) : null,
    });
    if (!isSaved) return;
    setName("");
    setQuantity("1");
    setDouble(false);
    front.clear();
    back.clear();
  };

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(true);
      }}
    >
      <div className={styles.faces}>
        <FaceSlot
          image={front.image}
          label={isDouble ? texts.front : texts.image}
          onChoose={choose(front)}
        />
        {isDouble && <FaceSlot image={back.image} label={texts.back} onChoose={choose(back)} />}
      </div>
      <div className={styles.fields}>
        <label>
          <span>{texts.name}</span>
          <input
            autoComplete="off"
            maxLength={MAX_CREATION_NAME}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </label>
        <TypeSelect onChange={setType} type={type} />
        <div>
          <Toggle checked={isDouble} icon="duplex" onChange={setDouble}>
            {texts.double}
          </Toggle>
        </div>
        <p className={styles.hint}>{texts.hint}</p>
        <SaveBar
          isBusy={isBusy}
          onKeep={() => void save(false)}
          onQuantity={setQuantity}
          quantity={quantity}
          target={target}
        >
          {children}
        </SaveBar>
      </div>
    </form>
  );
}
