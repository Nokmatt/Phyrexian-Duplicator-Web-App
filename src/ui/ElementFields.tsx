import type { ReactNode } from "react";
import { newCreationId } from "../adapters/creations.ts";
import { dressPart } from "../domain/dress.ts";
import type { FrameSet } from "../domain/frame-era.ts";
import {
  changeLayer,
  copyLayer,
  LAYER_LIMITS,
  LAYER_SHAPES,
  LAYER_SIZES,
  type Layer,
  MAX_LAYERS,
  resetLayer,
} from "../domain/layers.ts";
import {
  changePart,
  isPart,
  isPresent,
  listOf,
  PART_LIMITS,
  type Part,
  type PartStyle,
  PLAIN_PART,
  partStyle,
  setPresent,
  stepInStack,
} from "../domain/parts.ts";
import { SCENE_SIZE, type Scene } from "../domain/scene.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { ColorField } from "./ColorField.tsx";
import { EditionPicker } from "./EditionPicker.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { layerName } from "./LayerList.tsx";
import { Range } from "./Range.tsx";
import { Swatches } from "./Swatches.tsx";
import { SymbolPicker } from "./SymbolPicker.tsx";
import { Toggle } from "./Toggle.tsx";

/** Leur contenu s'écrit ou se choisit dans les réglages de la carte. */
const WITH_CONTENT: ReadonlySet<Part> = new Set([
  "border",
  "frame",
  "line",
  "art",
  "nameBar",
  "typeBar",
  "textBox",
  "name",
  "cost",
  "type",
  "symbol",
  "secondName",
  "sideMark",
  "otherFace",
  "colorDot",
  "text",
  "stats",
  "artist",
]);
/** Ceux-là se dessinent pareil à toute époque. */
const WITHOUT_ERA: ReadonlySet<Part> = new Set([
  "art",
  "cost",
  "symbol",
  "crown",
  "stamp",
  "secondBar",
  "secondName",
  "sideMark",
  "otherFace",
  "colorDot",
]);

type Props = {
  scene: Scene;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** `gesture` : tant qu'il ne change pas, tout compte pour une seule action à annuler. */
  onChange: (next: (scene: Scene) => Scene, gesture: string) => void;
  onAction: (next: (scene: Scene) => Scene) => void;
  onFinish: () => void;
  /** Mène au champ qui porte le contenu de cet élément. */
  onContent: (part: Part) => void;
};

/** Les réglages de l'élément choisi, sur la carte ou dans la liste. */
export function ElementFields(props: Props) {
  const { scene, selected, onSelect, onChange, onAction, onFinish, onContent } = props;
  const t = useIncubatorTexts().layers;
  const layer = scene.layers.find(({ id }) => id === selected);
  const part = selected && isPart(selected) && isPresent(scene, selected) ? selected : null;
  if (!selected || !(layer || part)) return <p className={styles.hint}>{t.pick}</p>;
  const isLocked = layer?.isLocked ?? (part !== null && partStyle(scene, part).isLocked);
  const list = listOf(scene);
  const at = list.indexOf(selected);

  const actions = (
    <div className={styles.actions}>
      {([1, -1] as const).map((step) => (
        <button
          disabled={step === 1 ? at === 0 : at === list.length - 1}
          key={step}
          onClick={() => onAction((side) => stepInStack(side, selected, step))}
          type="button"
        >
          <ActionIcon action={step === 1 ? "up" : "down"} />
          {step === 1 ? t.up : t.down}
        </button>
      ))}
      {layer && (
        <button
          disabled={scene.layers.length >= MAX_LAYERS}
          onClick={() => {
            const id = newCreationId();
            onAction((side) => ({ ...side, layers: copyLayer(side.layers, selected, id) }));
            onSelect(id);
          }}
          type="button"
        >
          <ActionIcon action="duplicate" />
          {t.copy}
        </button>
      )}
      <button
        disabled={isLocked}
        onClick={() =>
          onAction((side) =>
            part
              ? changePart(side, part, PLAIN_PART)
              : layer
                ? { ...side, layers: changeLayer(side.layers, layer.id, resetLayer(layer)) }
                : side,
          )
        }
        type="button"
      >
        <ActionIcon action="reset" />
        {t.reset}
      </button>
      <button
        disabled={isLocked}
        onClick={() => {
          onAction((side) =>
            part
              ? setPresent(side, part, false)
              : { ...side, layers: side.layers.filter(({ id }) => id !== selected) },
          );
          onSelect(null);
        }}
        type="button"
      >
        <ActionIcon action="delete" />
        {t.remove}
      </button>
    </div>
  );

  return (
    <section aria-label={t.chosen} className={styles.element}>
      <h3>{layer ? layerName(layer, t) : part && t.parts[part]}</h3>
      {layer ? (
        <LayerFields
          key={layer.id}
          layer={layer}
          onChange={(next, gesture) =>
            onChange(
              (side) => ({ ...side, layers: changeLayer(side.layers, layer.id, next) }),
              `${gesture} ${layer.id}`,
            )
          }
          onFinish={onFinish}
        >
          {actions}
        </LayerFields>
      ) : (
        part && (
          <PartFields
            key={part}
            onChange={(next, gesture) =>
              onChange((side) => changePart(side, part, next), `${gesture} ${part}`)
            }
            onContent={onContent}
            onFinish={onFinish}
            onStyle={(edition) => onAction((side) => dressPart(side, part, edition))}
            part={part}
            scene={scene}
          >
            {actions}
          </PartFields>
        )
      )}
    </section>
  );
}

/** Un élément de la carte elle-même. */
function PartFields({
  part,
  scene,
  onChange,
  onFinish,
  onContent,
  onStyle,
  children,
}: {
  part: Part;
  scene: Scene;
  onChange: (next: Partial<PartStyle>, gesture: string) => void;
  onFinish: () => void;
  onContent: (part: Part) => void;
  onStyle: (edition: FrameSet | null) => void;
  children: ReactNode;
}) {
  const { layers: t, editions } = useIncubatorTexts();
  const style = partStyle(scene, part);
  const range = (
    key: "opacity" | "scale" | "x" | "y" | "angle",
    steps: [number, number, number],
    shown: string,
    unit = 1,
  ) => (
    <Range
      disabled={style.isLocked}
      label={t.fields[key === "scale" ? "size" : key]}
      onChange={(value) => onChange({ [key]: value }, key)}
      onFinish={onFinish}
      limits={[...PART_LIMITS[key]]}
      range={steps}
      scale={unit}
      shown={shown}
      value={style[key]}
    />
  );
  const { width, height } = SCENE_SIZE;
  const percent = (value: number, whole: number) => `${Math.round((value / whole) * 1000) / 10} %`;
  return (
    <div className={styles.layerFields}>
      {style.isLocked && <p className={styles.hint}>{t.lockedHint}</p>}
      <div className={styles.actions}>
        {WITH_CONTENT.has(part) && (
          <button onClick={() => onContent(part)} type="button">
            <ActionIcon action="rename" />
            {t.content}
          </button>
        )}
      </div>
      {part === "symbol" && (
        <SymbolPicker
          onChoose={(set) => {
            onChange({ set, isRemoved: false }, "set");
            onFinish();
          }}
          scene={scene}
        />
      )}
      {!WITHOUT_ERA.has(part) && (
        <EditionPicker
          label={editions.part}
          none={editions.follow}
          onChoose={onStyle}
          value={style.set}
        />
      )}
      <Swatches
        color={style.color}
        disabled={style.isLocked}
        first={scene.tint}
        onChange={(color) => onChange({ color }, "color")}
        onFinish={onFinish}
      />
      {range("opacity", [0, 100, 1], `${style.opacity} %`)}
      {range("scale", [10, 300, 1], `${style.scale} %`)}
      <div className={styles.pair}>
        {range("x", [-width, width, 5], percent(style.x, width), 100 / width)}
        {range("y", [-height, height, 5], percent(style.y, height), 100 / height)}
      </div>
      {range("angle", [-180, 180, 1], `${style.angle}°`)}
      {children}
    </div>
  );
}

/** Un texte ou une image que la personne a posés. */
function LayerFields({
  layer,
  onChange,
  onFinish,
  children,
}: {
  layer: Layer;
  onChange: (next: Partial<Layer>, gesture: string) => void;
  onFinish: () => void;
  children: ReactNode;
}) {
  const t = useIncubatorTexts().layers;
  const percent = (value: number, whole: number) => Math.round((value / whole) * 100);
  const [min, max] = LAYER_SIZES[layer.kind];
  const range = (
    key: "opacity" | "size" | "x" | "y" | "angle",
    [from, to, step]: [number, number, number],
    shown: string,
    unit = 1,
  ) => (
    <Range
      disabled={layer.isLocked}
      label={t.fields[key]}
      onChange={(value) => onChange({ [key]: value }, key)}
      onFinish={onFinish}
      limits={key === "size" ? [1, LAYER_LIMITS.size] : [...PART_LIMITS[key]]}
      range={[from, to, step]}
      scale={unit}
      shown={shown}
      value={layer[key]}
    />
  );
  return (
    <div className={styles.layerFields}>
      {layer.isLocked && <p className={styles.hint}>{t.lockedHint}</p>}
      {layer.kind === "text" && (
        <>
          <label>
            <span>{t.fields.text}</span>
            <textarea
              disabled={layer.isLocked}
              maxLength={LAYER_LIMITS.text}
              onBlur={onFinish}
              onChange={(event) => onChange({ text: event.target.value }, "text")}
              rows={2}
              value={layer.text}
            />
          </label>
          <Swatches
            color={layer.color}
            disabled={layer.isLocked}
            onChange={(color) => color && onChange({ color }, "color")}
            onFinish={onFinish}
          />
          <ColorField
            color={layer.color}
            label={t.fields.color}
            disabled={layer.isLocked}
            onChange={(color) => onChange({ color }, "color")}
            onFinish={onFinish}
          />
          <div className={styles.actions}>
            <Toggle
              checked={layer.hasOutline}
              disabled={layer.isLocked}
              icon="foil"
              onChange={(hasOutline) => {
                onChange({ hasOutline }, "outline");
                onFinish();
              }}
            >
              {t.outline}
            </Toggle>
          </div>
        </>
      )}
      {layer.kind === "image" && (
        <>
          <fieldset className={styles.choices}>
            <legend>{t.shape}</legend>
            {LAYER_SHAPES.map((shape) => (
              <label key={shape}>
                <input
                  checked={layer.shape === shape}
                  disabled={layer.isLocked}
                  name={`shape ${layer.id}`}
                  onChange={() => {
                    onChange({ shape }, "shape");
                    onFinish();
                  }}
                  type="radio"
                />
                {t.shapes[shape]}
              </label>
            ))}
          </fieldset>
          <div className={styles.actions}>
            <Toggle
              checked={layer.isFlipped}
              disabled={layer.isLocked}
              icon="duplex"
              onChange={(isFlipped) => {
                onChange({ isFlipped }, "flip");
                onFinish();
              }}
            >
              {t.flip}
            </Toggle>
          </div>
          <Swatches
            color={layer.tint}
            disabled={layer.isLocked}
            first="#d4a93c"
            onChange={(tint) => onChange({ tint }, "color")}
            onFinish={onFinish}
          />
        </>
      )}
      {range("opacity", [0, 100, 1], `${layer.opacity} %`)}
      {range("size", [min, max, 10], `${percent(layer.size, 1500)} %`, 100 / 1500)}
      <div className={styles.pair}>
        {range("x", [0, 1500, 5], `${percent(layer.x, 1500)} %`, 100 / 1500)}
        {range("y", [0, 2100, 5], `${percent(layer.y, 2100)} %`, 100 / 2100)}
      </div>
      {range("angle", [-180, 180, 1], `${layer.angle}°`)}
      {children}
    </div>
  );
}
