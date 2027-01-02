import { PART_LIMITS } from "../domain/parts.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./IncubatorPage.module.css";
import { Range } from "./Range.tsx";
import { Swatches } from "./Swatches.tsx";
import { Toggle } from "./Toggle.tsx";

/** Le contour des lettres : avec ou sans, sa couleur, son épaisseur. */
export function OutlineFields({
  isOn,
  color,
  first,
  width,
  disabled,
  onToggle,
  onColor,
  onWidth,
  onFinish,
}: {
  isOn: boolean;
  color: string | null;
  /** La couleur proposée d'abord. */
  first: string;
  width: number;
  disabled: boolean;
  onToggle: (isOn: boolean) => void;
  onColor: (color: string | null) => void;
  onWidth: (width: number) => void;
  onFinish: () => void;
}) {
  const t = useIncubatorTexts().layers;
  const [min, max] = PART_LIMITS.outlineWidth;
  return (
    <>
      <div className={styles.actions}>
        <Toggle
          checked={isOn}
          disabled={disabled}
          icon="foil"
          onChange={(next) => {
            onToggle(next);
            onFinish();
          }}
        >
          {t.outline}
        </Toggle>
      </div>
      {isOn && (
        <>
          <Swatches
            color={color}
            disabled={disabled}
            first={first}
            label={t.letters.outlineColor}
            onChange={onColor}
            onFinish={onFinish}
          />
          <Range
            disabled={disabled}
            label={t.letters.outlineWidth}
            limits={[min, max]}
            onChange={onWidth}
            onFinish={onFinish}
            range={[1, 30, 1]}
            scale={1}
            shown={`${width} px`}
            value={width}
          />
        </>
      )}
    </>
  );
}
