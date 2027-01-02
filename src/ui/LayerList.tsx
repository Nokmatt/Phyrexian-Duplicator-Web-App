import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { newCreationId } from "../adapters/creations.ts";
import { readLayerImage } from "../adapters/layer-image.ts";
import { changeLayer, imageLayer, type Layer, MAX_LAYERS, textLayer } from "../domain/layers.ts";
import {
  addableParts,
  addPart,
  baseOf,
  changePart,
  hiddenOf,
  hideOnly,
  isPart,
  listOf,
  moveInStack,
  type PartId,
  partStyle,
  setPresent,
  stackOf,
} from "../domain/parts.ts";
import type { Scene } from "../domain/scene.ts";
import type { IncubatorTexts } from "../i18n/incubator.fr.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";

export const layerName = (layer: Layer, t: IncubatorTexts["layers"]): string =>
  (layer.kind === "text" ? layer.text.trim() : layer.name) || t.kinds[layer.kind];

/** « Nom », puis « Nom 2 » pour son premier double. */
export function partName(id: PartId, t: IncubatorTexts["layers"]): string {
  const [, number] = id.split("~");
  const base = baseOf(id);
  const name =
    base in t.parts ? t.parts[base as keyof typeof t.parts] : `${t.parts.badge} ${base.slice(5)}`;
  return number ? `${name} ${Number(number) + 1}` : name;
}
/** Retire un calque, quel qu'il soit. */
export const withoutLayer = (scene: Scene, id: string): Scene =>
  isPart(id)
    ? setPresent(scene, id, false)
    : { ...scene, layers: scene.layers.filter((layer) => layer.id !== id) };

/** Au-delà, le geste est un glissement et non un clic. */
export const DRAG_PX = 4;
type Drop = { id: string; side: "above" | "below" };
type Props = {
  scene: Scene;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Une action entière, à annuler d'un coup. */
  onAction: (next: (scene: Scene) => Scene) => void;
  onFileError: (failed: boolean) => void;
};

/** Tous les éléments de la carte, du dessus vers le fond : on les choisit, on les range. */
export function LayerList({ scene, selected, onSelect, onAction, onFileError }: Props) {
  const texts = useIncubatorTexts();
  const t = texts.layers;
  const file = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const grab = useRef<{ id: string; y: number; isMoving: boolean } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  // Choisi sur la carte, l'élément se montre aussi dans la liste, sans bouger la page.
  useEffect(() => {
    const rows = list.current;
    const row = rows?.querySelector<HTMLElement>("[data-selected]");
    if (!selected || !rows || !row) return;
    const { offsetTop: top, offsetHeight: height } = row;
    if (top < rows.scrollTop) rows.scrollTop = top;
    if (top + height > rows.scrollTop + rows.clientHeight)
      rows.scrollTop = top + height - rows.clientHeight;
  }, [selected]);
  /** Ce qui était masqué avant de ne montrer qu'un calque : un second clic le rend. */
  const before = useRef<string[]>([]);
  const all = listOf(scene);
  const hidden = hiddenOf(scene);
  const alone = hidden.length === all.length - 1 ? all.find((id) => !hidden.includes(id)) : null;
  const showAlone = (id: string) => {
    if (!alone) before.current = hidden;
    const next = id === alone ? before.current : all.filter((each) => each !== id);
    onAction((side) => hideOnly(side, next));
  };
  const isFull = scene.layers.length >= MAX_LAYERS;

  const add = (layer: Layer) => {
    onAction((side) => ({
      ...side,
      layers: [...side.layers, layer],
      // Un ordre déjà choisi reste, et le nouveau passe devant tout.
      order: side.order.length > 0 ? [...stackOf(side), layer.id] : [],
    }));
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

  const move = (event: PointerEvent<HTMLLIElement>) => {
    const from = grab.current;
    const rows = list.current;
    if (!from || !rows) return;
    if (!from.isMoving) {
      if (Math.abs(event.clientY - from.y) < DRAG_PX) return;
      from.isMoving = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const frame = rows.getBoundingClientRect();
    // Près d'un bord, la liste défile.
    if (event.clientY < frame.top + 24) rows.scrollTop -= 12;
    if (event.clientY > frame.bottom - 24) rows.scrollTop += 12;
    const all = [...rows.children] as HTMLElement[];
    const row = all.find((each) => event.clientY < each.getBoundingClientRect().bottom);
    const over = row ?? all.at(-1);
    const id = over?.getAttribute("data-id");
    if (!over || !id) return;
    const { top, height } = over.getBoundingClientRect();
    setDrop({ id, side: event.clientY < top + height / 2 ? "above" : "below" });
  };
  const release = (isDone: boolean) => {
    const from = grab.current;
    grab.current = null;
    setDrop(null);
    if (!isDone || !from?.isMoving || !drop) return;
    onAction((side) => moveInStack(side, from.id, drop.id, drop.side));
    onSelect(from.id);
  };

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
      <details className={styles.addLayer}>
        <summary>{t.add}</summary>
        <div className={styles.actions}>
          {addableParts(scene).map((part) => (
            <button
              aria-label={t.addNamed(partName(part, t))}
              className={styles.putBack}
              key={part}
              onClick={() => {
                const { id } = addPart(scene, part, t.sample);
                onAction((side) => addPart(side, part, t.sample).scene);
                onSelect(id);
              }}
              title={t.addNamed(partName(part, t))}
              type="button"
            >
              + {partName(part, t)}
            </button>
          ))}
        </div>
      </details>
      {isFull && <p className={styles.hint}>{t.full(MAX_LAYERS)}</p>}
      <ul className={styles.layerList} ref={list}>
        {all.map((id) => {
          const layer = isPart(id) ? null : scene.layers.find((each) => each.id === id);
          if (layer === undefined) return null;
          const style = layer ?? (isPart(id) ? partStyle(scene, id) : null);
          if (!style) return null;
          const { isHidden, isLocked } = style;
          const name = layer ? layerName(layer, t) : isPart(id) ? partName(id, t) : "";
          const set = (next: { isHidden?: boolean; isLocked?: boolean }) =>
            onAction((side) =>
              isPart(id)
                ? changePart(side, id, next)
                : { ...side, layers: changeLayer(side.layers, id, next) },
            );
          const remove = () => {
            onAction((side) => withoutLayer(side, id));
            if (id === selected) onSelect(null);
          };
          const canRemove = !isLocked && id !== "notice";
          return (
            <li
              data-drop={drop?.id === id ? drop.side : undefined}
              data-hidden={isHidden || undefined}
              data-id={id}
              data-selected={id === selected || undefined}
              key={id}
              onPointerCancel={() => release(false)}
              onPointerDown={(event) => {
                const target = event.target as Element;
                // Au doigt, seule la poignée déplace : ailleurs, la liste défile.
                if (event.pointerType !== "mouse" && !target.closest(`.${styles.handle}`)) return;
                if (event.button === 0) grab.current = { id, y: event.clientY, isMoving: false };
              }}
              onPointerMove={move}
              onPointerUp={() => release(true)}
            >
              <span aria-hidden="true" className={styles.handle} title={t.drag} />
              <button
                aria-pressed={id === selected}
                className={styles.layerName}
                onClick={() => onSelect(id === selected ? null : id)}
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.key !== "Delete" || !canRemove) return;
                  event.preventDefault();
                  remove();
                }}
                type="button"
              >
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
                aria-label={t.only(name)}
                aria-pressed={id === alone}
                onClick={() => showAlone(id)}
                title={id === alone ? t.showAll : t.only(name)}
                type="button"
              >
                <ActionIcon action="only" />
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
              <button
                aria-label={t.delete(name)}
                disabled={!canRemove}
                onClick={remove}
                title={id === "notice" ? t.noticeHint : t.delete(name)}
                type="button"
              >
                <ActionIcon action="delete" />
              </button>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
