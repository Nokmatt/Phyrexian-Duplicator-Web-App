import { type ReactNode, useEffect, useRef, useState } from "react";
import { toCardImage } from "../adapters/card-back.ts";
import { CREATION_TYPES, type CreationType, MAX_CREATION_NAME } from "../domain/creation.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { type FaceImage, FaceSlot } from "./FaceSlot.tsx";
import styles from "./IncubatorPage.module.css";
import type { SaveCard } from "./IncubatorPage.tsx";
import { usePastedImage } from "./pasted-image.ts";
import { type Place, SaveBar, type Target } from "./SaveBar.tsx";
import { Straighten } from "./Straighten.tsx";
import { Toggle } from "./Toggle.tsx";
import { TypeSelect } from "./TypeSelect.tsx";

/** Le même emplacement reçoit une image choisie, déposée ou remplacée. */
function useFace() {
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

type Props = {
  isBusy: boolean;
  /** La carte introuvable dont elle prend la place. */
  target?: string | undefined;
  /** Ce que cette carte peut devenir dans le deck, selon son nom. */
  targetOf: (name: string) => Target;
  onSave: SaveCard;
  onFileError: (failed: boolean) => void;
  children: ReactNode;
};

/** Une carte déjà faite ailleurs : une image par face suffit. */
export function ImageForm({ isBusy, target, targetOf, onSave, onFileError, children }: Props) {
  const texts = useIncubatorTexts();
  const [name, setName] = useState(target ?? "");
  const placement = targetOf(name);
  const [type, setType] = useState<CreationType>("creatures");
  const [quantity, setQuantity] = useState("1");
  const [isAll, setAll] = useState(true);
  const [isDouble, setDouble] = useState(false);
  const front = useFace();
  const back = useFace();
  const [tilted, setTilted] = useState<"front" | "back" | null>(null);

  const turned = tilted === "front" ? front : tilted === "back" ? back : null;
  const choose = (face: typeof front) => async (file: Blob) => {
    try {
      await face.choose(file);
      onFileError(false);
    } catch {
      onFileError(true);
    }
  };
  usePastedImage((image) => {
    if (!tilted) void choose(isDouble && front.image ? back : front)(image);
  });
  const save = async (place: Place) => {
    const images = await Promise.all([front.read(), ...(isDouble ? [back.read()] : [])]);
    const blobs = images.flatMap((image) => image ?? []);
    const isSaved = await onSave({
      name,
      typeLine: CREATION_TYPES[type],
      place,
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
        void save(placement ? { kind: "replace", isAll } : { kind: "add", quantity });
      }}
    >
      {turned?.source ? (
        <Straighten
          onCancel={() => setTilted(null)}
          onDone={(straight) => {
            turned.show(straight);
            setTilted(null);
            onFileError(false);
          }}
          onFail={() => onFileError(true)}
          photo={turned.source}
        />
      ) : (
        <div className={styles.faces}>
          <FaceSlot
            image={front.image}
            label={isDouble ? texts.front : texts.image}
            onChoose={choose(front)}
            onStraighten={() => setTilted("front")}
          />
          {isDouble && (
            <FaceSlot
              image={back.image}
              label={texts.back}
              onChoose={choose(back)}
              onStraighten={() => setTilted("back")}
            />
          )}
        </div>
      )}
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
          isAll={isAll}
          isBusy={isBusy}
          onAll={setAll}
          onPlace={(place) => void save(place)}
          onQuantity={setQuantity}
          quantity={quantity}
          target={placement}
        >
          {children}
        </SaveBar>
      </div>
    </form>
  );
}
