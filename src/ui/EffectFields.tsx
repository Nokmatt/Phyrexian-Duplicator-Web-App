import {
  type ArtEffects,
  EFFECT_LIMITS,
  EFFECTS,
  type EffectId,
  GLOW,
  MOODS,
  type Mood,
  moodOf,
} from "../domain/art-effects.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { ColorField } from "./ColorField.tsx";
import { Fold } from "./Fold.tsx";
import styles from "./IncubatorPage.module.css";
import { Range } from "./Range.tsx";

/** Les effets de l'illustration : une ambiance toute prête, puis chaque réglage. */
export function EffectFields({
  effects,
  onChange,
  onFinish,
}: {
  effects: ArtEffects;
  onChange: (effects: ArtEffects) => void;
  onFinish: () => void;
}) {
  const t = useIncubatorTexts().effects;
  const mood = moodOf(effects);
  const slider = (id: EffectId) => {
    const [min, max] = EFFECT_LIMITS[id];
    const value = effects[id] ?? 0;
    return (
      <Range
        key={id}
        label={t.names[id]}
        limits={[min, max]}
        onChange={(next) => onChange({ ...effects, [id]: Math.round(next) })}
        onFinish={onFinish}
        range={[min, max, 1]}
        scale={1}
        shown={`${value} %`}
        value={value}
      />
    );
  };
  return (
    <section aria-labelledby="effects-title" className={styles.effects}>
      <h3 id="effects-title">{t.title}</h3>
      <fieldset className={styles.choices}>
        <legend>{t.mood}</legend>
        {(Object.keys(MOODS) as Mood[]).map((each) => (
          <label key={each}>
            <input
              checked={mood === each}
              name="mood"
              onChange={() => {
                onChange(MOODS[each]);
                onFinish();
              }}
              type="radio"
            />
            {t.moods[each]}
          </label>
        ))}
      </fieldset>
      {slider("vignette")}
      <Fold id="effects" openAtFirst title={t.more}>
        {EFFECTS.filter((id) => id !== "vignette").map(slider)}
        {(effects.glow ?? 0) > 0 && (
          <ColorField
            color={effects.glowColor ?? GLOW}
            label={t.color}
            onChange={(glowColor) => onChange({ ...effects, glowColor })}
            onFinish={onFinish}
          />
        )}
      </Fold>
    </section>
  );
}
