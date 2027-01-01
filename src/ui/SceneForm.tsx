import {
  Fragment,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { type Draft, readDraft, writeDraft } from "../adapters/creations.ts";
import {
  loadSceneAssets,
  type PaintReport,
  paintScene,
  renderScene,
} from "../adapters/scene-painter.ts";
import { CREATION_TYPES, type CreationType } from "../domain/creation.ts";
import { change, redo, settle, startHistory, undo } from "../domain/history.ts";
import { LOW_DPI, printDpi } from "../domain/resolution.ts";
import {
  artResolution,
  EMPTY_SCENE,
  MAX_ZOOM,
  moveArt,
  readCost,
  SCENE_COLORS,
  SCENE_LIMITS,
  SCENE_SIZE,
  type Scene,
} from "../domain/scene.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./IncubatorPage.module.css";
import type { SaveCard } from "./IncubatorPage.tsx";
import { ActionIcon } from "./icons.tsx";
import { SaveBar } from "./SaveBar.tsx";
import { TypeSelect } from "./TypeSelect.tsx";

/** L'aperçu se dessine à mi-taille : il reste fluide, et le rendu final repart de la scène. */
const PREVIEW = 0.5;
const DRAFT_DELAY_MS = 400;
const MAX_ART_BYTES = 20_000_000;

/** Ce que l'historique retient. L'illustration y est une référence, jamais une copie. */
type Work = { scene: Scene; type: CreationType; art: Blob | null };
const EMPTY: Work = { scene: EMPTY_SCENE, type: "creatures", art: null };
const toWork = ({ scene, type, art }: Draft): Work => ({
  scene,
  type: type in CREATION_TYPES ? (type as CreationType) : "creatures",
  art: art ?? null,
});

type Props = {
  isBusy: boolean;
  /** Une carte à reprendre. Absente : le brouillon laissé la dernière fois. */
  initial: Work | null;
  /** La carte du deck à refaire. */
  target?: string | undefined;
  onSave: SaveCard;
  onFileError: (failed: boolean) => void;
  children: ReactNode;
};

/** L'éditeur : chaque réglage se voit aussitôt sur la carte, et s'annule. */
export function SceneForm({ isBusy, initial, target, onSave, onFileError, children }: Props) {
  const all = useTexts();
  const texts = all.incubator;
  const t = texts.editor;
  const [history, setHistory] = useState(() => startHistory<Work>(initial ?? EMPTY));
  const [isReading, setReading] = useState(true);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [report, setReport] = useState<PaintReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [quantity, setQuantity] = useState("1");
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const { scene, type, art } = history.present;
  const typeLabel = texts.types[type];

  useEffect(() => {
    let active = true;
    readDraft()
      .catch(() => null)
      .then((draft) => {
        if (!active) return;
        if (draft) {
          const before = startHistory(toWork(draft));
          // Une carte reprise passe devant le brouillon, et « Annuler » le rend.
          setHistory(initial ? settle(change(before, initial, "open")) : before);
        }
        setReading(false);
      });
    return () => {
      active = false;
    };
  }, [initial]);

  // Chaque action finie est gardée : fermer la page ne perd rien.
  useEffect(() => {
    if (isReading) return;
    const isEmpty = scene === EMPTY_SCENE && !art;
    const timer = setTimeout(() => {
      writeDraft(isEmpty ? null : { scene, type, ...(art ? { art } : {}) }).catch(() => {});
    }, DRAFT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [scene, type, art, isReading]);

  useEffect(() => {
    if (!art) return setBitmap(null);
    let active = true;
    createImageBitmap(art).then(
      (image) => (active ? setBitmap(image) : image.close()),
      () => active && setBitmap(null),
    );
    return () => {
      active = false;
    };
  }, [art]);

  const { credit, notice } = t;
  useEffect(() => {
    let active = true;
    const labels = { type: typeLabel, credit, notice };
    loadSceneAssets(scene).then(
      (assets) => {
        if (!active || !canvas.current) return;
        setReport(paintScene(canvas.current, scene, bitmap, assets, labels));
        setFailed(false);
      },
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [scene, bitmap, typeLabel, credit, notice]);

  const update = (next: Partial<Work>, gesture: string) =>
    setHistory((now) => change(now, { ...now.present, ...next }, gesture));
  const set = <Key extends keyof Scene>(key: Key, value: Scene[Key]) =>
    setHistory((now) =>
      change(now, { ...now.present, scene: { ...now.present.scene, [key]: value } }, key),
    );
  const finish = () => setHistory(settle);

  const chooseArt = async (chosen: Blob) => {
    try {
      if (chosen.size > MAX_ART_BYTES) throw new Error("Image trop lourde");
      (await createImageBitmap(chosen)).close();
      // Une nouvelle illustration repart centrée.
      setHistory((now) =>
        settle(
          change(
            now,
            { ...now.present, art: chosen, scene: { ...now.present.scene, art: EMPTY_SCENE.art } },
            "art-file",
          ),
        ),
      );
      onFileError(false);
    } catch {
      onFileError(true);
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = drag.current;
    if (!from || !bitmap) return;
    const scale = SCENE_SIZE.width / event.currentTarget.clientWidth;
    const dx = (event.clientX - from.x) * scale;
    const dy = (event.clientY - from.y) * scale;
    drag.current = { x: event.clientX, y: event.clientY };
    setHistory((now) => {
      const moved = { ...now.present.scene, art: moveArt(bitmap, now.present.scene, dx, dy) };
      return change(now, { ...now.present, scene: moved }, "drag");
    });
  };
  const endDrag = () => {
    drag.current = null;
    finish();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    // Dans un champ de texte, le navigateur annule la frappe en cours.
    const { target } = event;
    if (target instanceof HTMLTextAreaElement) return;
    if (target instanceof HTMLInputElement && !["range", "radio"].includes(target.type)) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    setHistory(key === "y" || event.shiftKey ? redo : undo);
  };

  const save = async (toDeck: boolean) => {
    const isSaved = await onSave({
      name: scene.name,
      typeLine: CREATION_TYPES[type],
      quantity: toDeck ? quantity : null,
      render: async () => ({
        images: [await renderScene(scene, bitmap, { type: typeLabel, credit, notice })],
        scene,
        ...(art ? { art } : {}),
      }),
    });
    if (!isSaved) return;
    setHistory(startHistory(EMPTY));
    setQuantity("1");
  };

  const input = (key: "name" | "cost" | "typeText" | "stats" | "artist", placeholder = "") => (
    <label>
      <span>{key === "name" ? texts.name : t.fields[key]}</span>
      <input
        autoComplete="off"
        maxLength={SCENE_LIMITS[key]}
        onBlur={finish}
        onChange={(event) => set(key, event.target.value)}
        placeholder={placeholder}
        value={scene[key]}
      />
    </label>
  );
  const area = (key: "rules" | "flavor", rows: number) => (
    <label>
      <span>{t.fields[key]}</span>
      <textarea
        aria-describedby={key === "rules" ? "rules-hint" : undefined}
        maxLength={SCENE_LIMITS[key]}
        onBlur={finish}
        onChange={(event) => set(key, event.target.value)}
        rows={rows}
        value={scene[key]}
      />
    </label>
  );
  const range = (
    label: string,
    value: number,
    [min, max, step]: [number, number, number],
    onChange: (value: number) => void,
    shown: string,
  ) => (
    <label className={styles.range}>
      <span>{label}</span>
      <input
        aria-label={label}
        aria-valuetext={shown}
        max={max}
        min={min}
        onBlur={finish}
        onChange={(event) => onChange(Number(event.target.value))}
        onPointerUp={finish}
        step={step}
        type="range"
        value={value}
      />
      <span className={styles.value}>{shown}</span>
    </label>
  );

  const dpi = bitmap ? printDpi(artResolution(bitmap, scene)) : null;
  const warnings = [
    ...(readCost(scene.cost) === null ? [t.warnings.cost] : []),
    ...(report?.unknown.length ? [t.warnings.symbols(report.unknown.join(" "))] : []),
    ...(report
      ? (["name", "type", "text", "stats"] as const).flatMap((part) =>
          report.fits[part] ? [] : [t.warnings.tooLong[part]],
        )
      : []),
    ...(dpi !== null && dpi < LOW_DPI ? [t.warnings.blurry(dpi)] : []),
    ...(failed ? [t.warnings.font] : []),
  ];

  return (
    <form
      className={styles.form}
      noValidate
      onKeyDown={onKeyDown}
      onSubmit={(event) => {
        event.preventDefault();
        void save(true);
      }}
    >
      <div className={styles.stage}>
        <canvas
          aria-label={t.preview(scene.name)}
          className={styles.canvas}
          data-draggable={bitmap ? true : undefined}
          height={SCENE_SIZE.height * PREVIEW}
          onPointerCancel={endDrag}
          onPointerDown={(event) => {
            if (!bitmap) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          ref={canvas}
          role="img"
          width={SCENE_SIZE.width * PREVIEW}
        />
        <div className={styles.actions}>
          <button
            aria-disabled={history.past.length === 0}
            onClick={() => setHistory(undo)}
            title="Ctrl + Z"
            type="button"
          >
            <ActionIcon action="undo" />
            {t.undo}
          </button>
          <button
            aria-disabled={history.future.length === 0}
            onClick={() => setHistory(redo)}
            title="Ctrl + Y"
            type="button"
          >
            <ActionIcon action="redo" />
            {t.redo}
          </button>
          <button
            onClick={() => setHistory((now) => settle(change(settle(now), { ...EMPTY }, "empty")))}
            type="button"
          >
            <ActionIcon action="reset" />
            {t.empty}
          </button>
        </div>
        {warnings.length > 0 && (
          <ul aria-label={t.warnings.title} className={styles.warnings}>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
      </div>
      <div className={styles.fields}>
        <div className={styles.heading}>
          {input("name")}
          {input("cost", "2RR")}
        </div>
        <div className={styles.pair}>
          <TypeSelect
            onChange={(next) => {
              update({ type: next }, "type");
              finish();
            }}
            type={type}
          />
          {input("typeText", typeLabel)}
        </div>
        <div className={styles.actions}>
          <button onClick={() => file.current?.click()} type="button">
            <ActionIcon action="fullArt" />
            {art ? t.changeArt : t.chooseArt}
          </button>
          <input
            accept="image/png,image/jpeg,image/webp"
            aria-label={t.chooseArt}
            hidden
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              event.target.value = "";
              if (chosen) void chooseArt(chosen);
            }}
            ref={file}
            type="file"
          />
          {dpi !== null && <span className={styles.value}>{t.artDpi(dpi)}</span>}
        </div>
        {bitmap && (
          <>
            {range(
              t.zoom,
              scene.art.zoom,
              [1, MAX_ZOOM, 0.05],
              (zoom) => set("art", { ...scene.art, zoom }),
              `${Math.round(scene.art.zoom * 100)} %`,
            )}
            <div className={styles.pair}>
              {(["x", "y"] as const).map((axis) => (
                <Fragment key={axis}>
                  {range(
                    t.position[axis],
                    scene.art[axis],
                    [-1, 1, 0.02],
                    (value) => set("art", { ...scene.art, [axis]: value }),
                    `${Math.round(scene.art[axis] * 100)} %`,
                  )}
                </Fragment>
              ))}
            </div>
          </>
        )}
        <fieldset className={styles.choices}>
          <legend>{t.layout}</legend>
          {(["framed", "fullArt"] as const).map((each) => (
            <label key={each}>
              <input
                checked={scene.layout === each}
                name="layout"
                onChange={() => {
                  set("layout", each);
                  finish();
                }}
                type="radio"
              />
              {t.layouts[each]}
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.choices}>
          <legend>{t.color}</legend>
          {(["auto", ...SCENE_COLORS] as const).map((each) => (
            <label key={each}>
              <input
                checked={scene.color === each}
                name="color"
                onChange={() => {
                  set("color", each);
                  finish();
                }}
                type="radio"
              />
              {t.colors[each]}
            </label>
          ))}
        </fieldset>
        {range(t.veil, scene.veil, [0, 100, 1], (veil) => set("veil", veil), `${scene.veil} %`)}
        {area("rules", 4)}
        <p className={styles.hint} id="rules-hint">
          {t.rulesHint}
        </p>
        {area("flavor", 2)}
        <div className={styles.pair}>
          {input("artist")}
          {input("stats", "3/3")}
        </div>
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
