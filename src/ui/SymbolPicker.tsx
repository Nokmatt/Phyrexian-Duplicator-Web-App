import type { FrameSet } from "../domain/frame-era.ts";
import { partStyle } from "../domain/parts.ts";
import type { Scene } from "../domain/scene.ts";
import { ANVIL } from "../domain/set-mark.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { EditionPicker } from "./EditionPicker.tsx";
import styles from "./IncubatorPage.module.css";
import { Toggle } from "./Toggle.tsx";

type Props = {
  scene: Scene;
  /** Le code de l'extension, notre enclume, ou `null` : celui de la carte. */
  onChoose: (set: string | null) => void;
};

/** Le symbole de n'importe quelle extension, celui de la carte d'origine par défaut. */
export function SymbolPicker({ scene, onChoose }: Props) {
  const t = useIncubatorTexts().editions;
  const { set, isLocked } = partStyle(scene, "symbol");
  const isAnvil = set === ANVIL || (!set && !scene.set);
  return (
    <div className={styles.source}>
      <EditionPicker
        label={t.symbol}
        none={scene.set ? t.symbolOfCard : t.anvil}
        onChoose={(edition: FrameSet | null) => onChoose(edition?.code.toLowerCase() ?? null)}
        value={set === ANVIL ? null : set}
      />
      {scene.set && (
        <div className={styles.actions}>
          <Toggle
            checked={isAnvil}
            disabled={isLocked}
            icon="foil"
            onChange={(isOn) => onChoose(isOn ? ANVIL : null)}
          >
            {t.anvil}
          </Toggle>
        </div>
      )}
    </div>
  );
}
