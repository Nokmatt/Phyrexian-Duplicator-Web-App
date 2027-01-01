import { useRef } from "react";
import { newCreationId } from "../adapters/creations.ts";
import { readLayerImage } from "../adapters/layer-image.ts";
import {
  changeLayer,
  copyLayer,
  imageLayer,
  LAYER_LIMITS,
  LAYER_SHAPES,
  LAYER_SIZES,
  type Layer,
  MAX_LAYERS,
  raiseLayer,
  resetLayer,
  textLayer,
} from "../domain/layers.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { ColorField } from "./ColorField.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import { Range } from "./Range.tsx";
import { Toggle } from "./Toggle.tsx";

type Props = {
  layers: Layer[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** `gesture` : tant qu'il ne change pas, tout compte pour une seule action à annuler. */
  onChange: (layers: Layer[], gesture: string) => void;
  onFinish: () => void;
  onFileError: (failed: boolean) => void;
};

/** Textes et images posés par-dessus la carte, du dessus vers le fond. */
export function LayerPanel({ layers, selected, onSelect, onChange, onFinish, onFileError }: Props) {
  const t = useIncubatorTexts().layers;
  const file = useRef<HTMLInputElement>(null);
  const current = layers.find(({ id }) => id === selected);
  const isFull = layers.length >= MAX_LAYERS;

  const once = (next: Layer[], gesture: string) => {
    onFinish();
    onChange(next, gesture);
    onFinish();
  };
  const add = (layer: Layer) => {
    once([...layers, layer], `add ${layer.id}`);
    onSelect(layer.id);
  };
  const addImage = async (chosen: File) => {
    try {
      const image = await readLayerImage(chosen);
      add(imageLayer(newCreationId(), chosen.name.replace(/\.[^.]+$/, ""), image));
      onFileError(false);
    } catch {
      onFileError(true);
    }
  };
  const nameOf = (layer: Layer) =>
    (layer.kind === "text" ? layer.text.trim() : layer.name) || t.kinds[layer.kind];

  return (
    <fieldset className={styles.layers}>
      <legend>{t.title}</legend>
      <div className={styles.actions}>
        <button
          disabled={isFull}
          onClick={() => add(textLayer(newCreationId(), t.sample))}
          type="button"
        >
          <ActionIcon action="rename" />
          {t.addText}
        </button>
        <button disabled={isFull} onClick={() => file.current?.click()} type="button">
          <ActionIcon action="fullArt" />
          {t.addImage}
        </button>
        <input
          accept="image/png,image/jpeg,image/webp"
          aria-label={t.addImage}
          hidden
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = "";
            if (chosen) void addImage(chosen);
          }}
          ref={file}
          type="file"
        />
      </div>
      {isFull && <p className={styles.hint}>{t.full(MAX_LAYERS)}</p>}
      {layers.length > 0 && (
        <ul className={styles.layerList}>
          {layers.toReversed().map((layer) => {
            const { id, isHidden, isLocked } = layer;
            const name = nameOf(layer);
            const set = (next: Partial<Layer>) => once(changeLayer(layers, id, next), `set ${id}`);
            return (
              <li data-selected={id === selected || undefined} key={id}>
                <button
                  aria-expanded={id === selected}
                  className={styles.layerName}
                  onClick={() => onSelect(id === selected ? null : id)}
                  type="button"
                >
                  <ActionIcon action={layer.kind === "text" ? "rename" : "fullArt"} />
                  <span>{name}</span>
                </button>
                <button
                  aria-label={t.hide(name)}
                  aria-pressed={isHidden}
                  onClick={() => set({ isHidden: !isHidden })}
                  title={isHidden ? t.hidden : t.visible}
                  type="button"
                >
                  <ActionIcon action={isHidden ? "hidden" : "visible"} />
                </button>
                <button
                  aria-label={t.lock(name)}
                  aria-pressed={isLocked}
                  onClick={() => set({ isLocked: !isLocked })}
                  title={isLocked ? t.locked : t.unlocked}
                  type="button"
                >
                  <ActionIcon action={isLocked ? "lock" : "unlock"} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {current && (
        <LayerFields
          key={current.id}
          layer={current}
          onChange={(next, gesture) =>
            onChange(changeLayer(layers, current.id, next), `${gesture} ${current.id}`)
          }
          onFinish={onFinish}
        >
          <div className={styles.actions}>
            {([1, -1] as const).map((step) => (
              <button
                disabled={raiseLayer(layers, current.id, step) === layers}
                key={step}
                onClick={() => once(raiseLayer(layers, current.id, step), `order ${step}`)}
                type="button"
              >
                <ActionIcon action={step === 1 ? "up" : "down"} />
                {step === 1 ? t.up : t.down}
              </button>
            ))}
            <button
              disabled={isFull}
              onClick={() => {
                const id = newCreationId();
                once(copyLayer(layers, current.id, id), `copy ${id}`);
                onSelect(id);
              }}
              type="button"
            >
              <ActionIcon action="duplicate" />
              {t.copy}
            </button>
            <button
              disabled={current.isLocked}
              onClick={() => once(changeLayer(layers, current.id, resetLayer(current)), "reset")}
              type="button"
            >
              <ActionIcon action="reset" />
              {t.reset}
            </button>
            <button
              disabled={current.isLocked}
              onClick={() => {
                once(
                  layers.filter(({ id }) => id !== current.id),
                  `remove ${current.id}`,
                );
                onSelect(null);
              }}
              type="button"
            >
              <ActionIcon action="delete" />
              {t.remove}
            </button>
          </div>
        </LayerFields>
      )}
    </fieldset>
  );
}

function LayerFields({
  layer,
  onChange,
  onFinish,
  children,
}: {
  layer: Layer;
  onChange: (next: Partial<Layer>, gesture: string) => void;
  onFinish: () => void;
  children: React.ReactNode;
}) {
  const t = useIncubatorTexts().layers;
  const percent = (value: number, whole: number) => Math.round((value / whole) * 100);
  const [min, max] = LAYER_SIZES[layer.kind];
  const range = (
    key: "opacity" | "size" | "x" | "y" | "angle",
    [from, to, step]: [number, number, number],
    shown: string,
    scale = 1,
  ) => (
    <Range
      disabled={layer.isLocked}
      label={t.fields[key]}
      onChange={(value) => onChange({ [key]: value }, key)}
      onFinish={onFinish}
      range={[from, to, step]}
      scale={scale}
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
