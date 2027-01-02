import type { CardFace } from "../domain/card.ts";
import { type Creation, type Remade, remadeFaces } from "../domain/creation.ts";
import { useTexts } from "../i18n/language.ts";
import { ImageQuality } from "./ImageQuality.tsx";
import styles from "./PrintingGallery.module.css";

type Props = {
  remades: readonly Remade[];
  isChosen: (remade: Remade) => boolean;
  onPick: (remade: Remade) => void;
  shownUrl: (url: string) => string | undefined;
};

/** Les visuels faits par la personne dans Incubator, avant ceux des sites. */
export function OwnThumbs({ remades, isChosen, onPick, shownUrl }: Props) {
  const texts = useTexts().duplicator;
  const faceOf = (creation: Creation) => remadeFaces(creation)[0] as CardFace;
  return remades.map((remade) => {
    const { id, name } = remade.creation;
    const face = faceOf(remade.creation);
    return (
      <label className={styles.thumb} key={id}>
        <img
          alt=""
          data-preview
          height={680}
          loading="lazy"
          src={shownUrl(face.previewUrl)}
          width={488}
        />
        <span className={styles.origin}>
          <span id={`own-${id}`}>Incubator</span>
        </span>
        <ImageQuality faces={[face]} id={`own-quality-${id}`} />
        <input
          aria-describedby={`own-${id} own-quality-${id}`}
          aria-label={`${texts.creation} : ${name}`}
          checked={isChosen(remade)}
          className={styles.srOnly}
          name="printing"
          onChange={() => onPick(remade)}
          type="radio"
        />
      </label>
    );
  });
}
