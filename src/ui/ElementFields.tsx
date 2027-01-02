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
  baseOf,
  changePart,
  hasLetters,
  isCopy,
  isPart,
  isPresent,
  isTextPart,
  listOf,
  PART_LIMITS,
  type Part,
  type PartId,
  type PartStyle,
  PLAIN_PART,
  partStyle,
  stepInStack,
  TEXT_FIELDS,
} from "../domain/parts.ts";
import { SCENE_LIMITS, SCENE_SIZE, type Scene } from "../domain/scene.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { ColorField } from "./ColorField.tsx";
import { EditionPicker } from "./EditionPicker.tsx";
import { FontField } from "./FontField.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { layerName, partName, withoutLayer } from "./LayerList.tsx";
import { OutlineFields } from "./OutlineFields.tsx";
import { Range } from "./Range.tsx";
import { Swatches } from "./Swatches.tsx";
import { SymbolPicker } from "./SymbolPicker.tsx";
import { Toggle } from "./Toggle.tsx";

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
  "notice",
]);
/** La hauteur des lettres quand personne n'en choisit une. */
const FIRST_SIZES: Partial<Record<Part, number>> = {
  name: 85,
  secondName: 49,
  otherFace: 54,
  type: 72,
  text: 62,
  stats: 77,
  artist: 38,
  notice: 36,
};

type Props = {
  scene: Scene;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** `gesture` : tant qu'il ne change pas, tout compte pour une seule action à annuler. */
  onChange: (next: (scene: Scene) => Scene, gesture: string) => void;
  onAction: (next: (scene: Scene) => Scene) => void;
  onFinish: () => void;
  /** Montre la carte ainsi, sans rien changer. null : la carte comme elle est. */
  onPreview: (next: ((scene: Scene) => Scene) | null) => void;
  /** Les réglages de la carte qui ne touchent que cet élément. */
  content: (part: Part) => ReactNode;
};

/** Les réglages de l'élément choisi, sur la carte ou dans la liste. */
export function ElementFields(props: Props) {
  const { scene, selected, onSelect, onChange, onAction, onFinish, onPreview, content } = props;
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
              ? changePart(side, part, { ...PLAIN_PART, text: partStyle(side, part).text })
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
        disabled={isLocked || selected === "notice"}
        onClick={() => {
          onAction((side) => withoutLayer(side, selected));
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
      <div className={styles.elementHead}>
        <h3>{layer ? layerName(layer, t) : part && partName(part, t)}</h3>
        <button onClick={() => onSelect(null)} type="button">
          <ActionIcon action="reset" />
          {t.whole}
        </button>
      </div>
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
          onPreview={(next) =>
            onPreview(
              next && ((side) => ({ ...side, layers: changeLayer(side.layers, layer.id, next) })),
            )
          }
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
            onFinish={onFinish}
            onPreview={(next) => onPreview(next && ((side) => changePart(side, part, next)))}
            onStyle={(edition) => onAction((side) => dressPart(side, part, edition))}
            content={isCopy(part) ? null : content(baseOf(part))}
            id={part}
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
  id,
  scene,
  content,
  onChange,
  onFinish,
  onPreview,
  onStyle,
  children,
}: {
  id: PartId;
  scene: Scene;
  onChange: (next: Partial<PartStyle>, gesture: string) => void;
  onFinish: () => void;
  onPreview: (next: Partial<PartStyle> | null) => void;
  content: ReactNode;
  onStyle: (edition: FrameSet | null) => void;
  children: ReactNode;
}) {
  const { layers: t, editions } = useIncubatorTexts();
  const part = baseOf(id);
  const style = partStyle(scene, id);
  const letters = hasLetters(part);
  const size = style.size ?? FIRST_SIZES[part] ?? 60;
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
      {part === "notice" && <p className={styles.hint}>{t.noticeHint}</p>}
      {content}
      {isCopy(id) && isTextPart(part) && (
        <label>
          <span>{t.letters.text}</span>
          <textarea
            disabled={style.isLocked}
            maxLength={SCENE_LIMITS[TEXT_FIELDS[part]]}
            onBlur={onFinish}
            onChange={(event) => onChange({ text: event.target.value }, "text")}
            rows={part === "text" ? 4 : 1}
            value={style.text ?? scene[TEXT_FIELDS[part]]}
          />
        </label>
      )}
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
        label={letters ? t.fields.color : undefined}
        onChange={(color) => onChange({ color }, "color")}
        onFinish={onFinish}
      />
      {letters && (
        <>
          <OutlineFields
            color={style.outline}
            disabled={style.isLocked}
            first="#16110f"
            isOn={style.outline !== null}
            onColor={(outline) => onChange({ outline: outline ?? "#16110f" }, "outline")}
            onFinish={onFinish}
            onToggle={(isOn) => onChange({ outline: isOn ? "#16110f" : null }, "outline")}
            onWidth={(outlineWidth) => onChange({ outlineWidth }, "outlineWidth")}
            width={style.outlineWidth}
          />
          <FontField
            disabled={style.isLocked}
            font={style.font}
            onChange={(font) => onChange({ font }, "font")}
            onFinish={onFinish}
            onPreview={(font) => onPreview(font === undefined ? null : { font })}
          />
          <Range
            disabled={style.isLocked}
            label={t.letters.size}
            limits={[...PART_LIMITS.size]}
            onChange={(size) => onChange({ size }, "size")}
            onFinish={onFinish}
            range={[20, 200, 1]}
            scale={1}
            shown={`${size} px`}
            value={size}
          />
          <div className={styles.actions}>
            <Toggle
              checked={style.size === null}
              disabled={style.isLocked}
              icon="reset"
              onChange={(isAuto) => {
                onChange({ size: isAuto ? null : size }, "size");
                onFinish();
              }}
            >
              {t.letters.autoSize}
            </Toggle>
          </div>
        </>
      )}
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
  onPreview,
  children,
}: {
  layer: Layer;
  onChange: (next: Partial<Layer>, gesture: string) => void;
  onFinish: () => void;
  onPreview: (next: { font: string | null } | null) => void;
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
      label={key === "size" && layer.kind === "text" ? t.letters.size : t.fields[key]}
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
          <OutlineFields
            color={layer.outline}
            disabled={layer.isLocked}
            first="#16110f"
            isOn={layer.hasOutline}
            onColor={(outline) => onChange({ outline }, "outline")}
            onFinish={onFinish}
            onToggle={(hasOutline) => onChange({ hasOutline }, "outline")}
            onWidth={(outlineWidth) => onChange({ outlineWidth }, "outlineWidth")}
            width={layer.outlineWidth ?? Math.max(2, Math.round(layer.size * 0.045))}
          />
          <FontField
            disabled={layer.isLocked}
            font={layer.font}
            onChange={(font) => onChange({ font }, "font")}
            onFinish={onFinish}
            onPreview={(font) => onPreview(font === undefined ? null : { font })}
          />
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
      {layer.kind === "text"
        ? range("size", [min, max, 1], `${Math.round(layer.size)} px`, 1)
        : range("size", [min, max, 10], `${percent(layer.size, 1500)} %`, 100 / 1500)}
      <div className={styles.pair}>
        {range("x", [0, 1500, 5], `${percent(layer.x, 1500)} %`, 100 / 1500)}
        {range("y", [0, 2100, 5], `${percent(layer.y, 2100)} %`, 100 / 2100)}
      </div>
      {range("angle", [-180, 180, 1], `${layer.angle}°`)}
      {children}
    </div>
  );
}
