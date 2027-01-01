import {
  Fragment,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type Arts,
  cardFile,
  type Draft,
  newCreationId,
  readDraft,
  writeDraft,
} from "../adapters/creations.ts";
import {
  loadSceneAssets,
  type PaintReport,
  paintScene,
  renderScene,
} from "../adapters/scene-painter.ts";
import { useCreationsStore } from "../app/creations-store.ts";
import { CREATION_TYPES, type CreationType } from "../domain/creation.ts";
import { change, redo, settle, startHistory, undo } from "../domain/history.ts";
import { changeLayer, placeLayer } from "../domain/layers.ts";
import { readCost } from "../domain/mana.ts";
import { LOW_DPI, printDpi } from "../domain/resolution.ts";
import {
  artResolution,
  EMPTY_SCENE,
  MAX_ZOOM,
  MIN_ZOOM,
  moveArt,
  RARITIES,
  SCENE_COLORS,
  SCENE_LAYOUTS,
  SCENE_LIMITS,
  SCENE_SIZE,
  type Scene,
  withStyle,
} from "../domain/scene.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { ColorField } from "./ColorField.tsx";
import { downloadFile } from "./download.ts";
import styles from "./IncubatorPage.module.css";
import type { SaveCard } from "./IncubatorPage.tsx";
import { ActionIcon } from "./icons.tsx";
import { LargeView } from "./LargeView.tsx";
import { LayerPanel } from "./LayerPanel.tsx";
import { usePastedImage } from "./pasted-image.ts";
import { Range } from "./Range.tsx";
import { SaveBar } from "./SaveBar.tsx";
import { Toggle } from "./Toggle.tsx";
import { TypeSelect } from "./TypeSelect.tsx";

/** L'aperçu se dessine à mi-taille : il reste fluide, et le rendu final repart de la scène. */
const PREVIEW = 0.5;
const DRAFT_DELAY_MS = 400;
const MAX_ART_BYTES = 20_000_000;

/** Ce que l'historique retient. L'illustration y est une référence, jamais une copie. */
type Side = { scene: Scene; art: Blob | null };
type Work = Side & { type: CreationType; back: Side | null };
const EMPTY: Work = { scene: EMPTY_SCENE, type: "creatures", art: null, back: null };
const toWork = ({ scene, type, art, back, backArt }: Draft): Work => ({
  scene,
  type: type in CREATION_TYPES ? (type as CreationType) : "creatures",
  art: art ?? null,
  back: back ? { scene: back, art: backArt ?? null } : null,
});

/** Les illustrations choisies, sous la forme que garde le navigateur. */
const artsOf = ({ art, back }: Work): Arts => ({
  ...(art ? { art } : {}),
  ...(back?.art ? { backArt: back.art } : {}),
});
const sidesOf = (work: Work) => ({
  ...artsOf(work),
  ...(work.back ? { back: work.back.scene } : {}),
});

type Props = {
  isBusy: boolean;
  /** Une carte à reprendre. Absente : le brouillon laissé la dernière fois. */
  initial: Work | null;
  /** Une carte du deck se refait face par face. */
  oneFace: boolean;
  /** La carte du deck à remplacer. */
  target?: string | undefined;
  onSave: SaveCard;
  onFileError: (failed: boolean) => void;
  children: ReactNode;
};

/** L'éditeur : chaque réglage se voit aussitôt sur la carte, et s'annule. */
export function SceneForm({
  isBusy,
  initial,
  oneFace,
  target,
  onSave,
  onFileError,
  children,
}: Props) {
  const texts = useIncubatorTexts();
  const t = texts.editor;
  const [history, setHistory] = useState(() => startHistory<Work>(initial ?? EMPTY));
  const [isReading, setReading] = useState(true);
  const [face, setFace] = useState<0 | 1>(0);
  const [loaded, setLoaded] = useState<{ art: Blob; image: ImageBitmap } | null>(null);
  const [report, setReport] = useState<PaintReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [quantity, setQuantity] = useState("1");
  /** Le calque ouvert : c'est lui que le doigt déplace. */
  const [layer, setLayer] = useState<string | null>(null);
  const [isDropping, setDropping] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [draftState, setDraftState] = useState<"saved" | "failed" | "conflict">("saved");
  const revision = useRef<string | undefined>(undefined);
  const writing = useRef(Promise.resolve());
  const pending = useRef<(() => void) | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const { type, back } = history.present;
  // « Annuler » peut retirer le verso affiché : le recto revient.
  const isBack = face === 1 && back !== null;
  const { scene, art } = isBack ? back : history.present;
  const bitmap = loaded && loaded.art === art ? loaded.image : null;
  const typeLabel = texts.types[type];

  useEffect(() => {
    let active = true;
    readDraft()
      .catch(() => null)
      .then((draft) => {
        if (!active) return;
        if (draft) {
          revision.current = draft.revision;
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
    const { present } = history;
    const isEmpty = present.scene === EMPTY_SCENE && !present.art && !present.back;
    if (draftState === "conflict") return;
    const draft = { scene: present.scene, type: present.type, ...sidesOf(present) };
    const write = () => {
      pending.current = null;
      // L'une après l'autre : chaque écriture part de la version de la précédente.
      writing.current = writing.current.then(async () => {
        const written = await writeDraft(isEmpty ? null : draft, revision.current).catch(
          () => "failed" as const,
        );
        if (typeof written === "string") return setDraftState(written);
        revision.current = written.revision;
        setDraftState("saved");
      });
    };
    pending.current = write;
    const timer = setTimeout(write, DRAFT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [history, isReading, draftState]);

  // Quitter l'écran juste après une saisie ne la perd pas.
  useEffect(() => () => pending.current?.(), []);

  /** Deux onglets ont modifié la même carte : la personne choisit, et « Annuler » rend l'autre choix. */
  const settleConflict = async (takeOther: boolean) => {
    const other = await readDraft().catch(() => null);
    revision.current = other?.revision;
    if (takeOther && other)
      setHistory((now) => settle(change(settle(now), toWork(other), "other")));
    setDraftState("saved");
  };

  useEffect(() => {
    if (!art) return setLoaded(null);
    let active = true;
    createImageBitmap(art).then(
      (image) => (active ? setLoaded({ art, image }) : image.close()),
      () => active && setLoaded(null),
    );
    return () => {
      active = false;
    };
  }, [art]);

  const { notice } = t;
  useEffect(() => {
    let active = true;
    const labels = { type: typeLabel, notice };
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
  }, [scene, bitmap, typeLabel, notice]);

  const update = (next: Partial<Work>, gesture: string) =>
    setHistory((now) => change(now, { ...now.present, ...next }, gesture));
  /** Change la face affichée. */
  const updateSide = (next: (side: Side) => Partial<Side>, gesture: string) =>
    setHistory((now) => {
      const { present } = now;
      const edited =
        isBack && present.back
          ? { ...present, back: { ...present.back, ...next(present.back) } }
          : { ...present, ...next(present) };
      return change(now, edited, `${gesture} ${face}`);
    });
  const set = <Key extends keyof Scene>(key: Key, value: Scene[Key]) =>
    updateSide((side) => ({ scene: { ...side.scene, [key]: value } }), key);
  const finish = () => setHistory(settle);

  const chooseArt = async (chosen: Blob) => {
    try {
      if (chosen.size > MAX_ART_BYTES) throw new Error("Image trop lourde");
      (await createImageBitmap(chosen)).close();
      // Une nouvelle illustration repart centrée.
      updateSide(
        (side) => ({ art: chosen, scene: { ...side.scene, art: EMPTY_SCENE.art } }),
        "art-file",
      );
      finish();
      onFileError(false);
    } catch {
      onFileError(true);
    }
  };

  usePastedImage((image) => void chooseArt(image));

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = drag.current;
    if (!from || !canDrag) return;
    const scale = SCENE_SIZE.width / event.currentTarget.clientWidth;
    const dx = (event.clientX - from.x) * scale;
    const dy = (event.clientY - from.y) * scale;
    drag.current = { x: event.clientX, y: event.clientY };
    if (held) {
      const { id, x, y } = held;
      const layers = changeLayer(scene.layers, id, placeLayer(x + dx, y + dy));
      updateSide((side) => ({ scene: { ...side.scene, layers } }), "drag");
    } else if (bitmap)
      updateSide(
        (side) => ({ scene: { ...side.scene, art: moveArt(bitmap, side.scene, dx, dy) } }),
        "drag",
      );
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

  const render = async () => {
    const { present } = history;
    const sides: Side[] = [present, ...(present.back ? [present.back] : [])];
    return {
      images: await Promise.all(
        sides.map((side) => renderScene(side.scene, side.art, { type: typeLabel, notice })),
      ),
      scene: present.scene,
      ...(present.back ? { back: present.back.scene } : {}),
      arts: artsOf(present),
    };
  };

  const exportCard = async () => {
    try {
      const { images, arts, ...scenes } = await render();
      const name = history.present.scene.name.trim() || texts.types[type];
      const typeLine = CREATION_TYPES[type];
      downloadFile(await cardFile({ name, typeLine, ...scenes }, images, arts), `${name}.json`);
      onFileError(false);
    } catch {
      onFileError(true);
    }
  };

  const save = async (toDeck: boolean) => {
    const isSaved = await onSave({
      name: history.present.scene.name,
      typeLine: CREATION_TYPES[type],
      quantity: toDeck ? quantity : null,
      render,
    });
    if (!isSaved) return;
    // La page a pu changer entre-temps : le brouillon fini ne doit pas revenir.
    pending.current = null;
    writing.current = writing.current.then(async () => {
      const cleared = await writeDraft(null, revision.current).catch(() => null);
      if (cleared && cleared !== "conflict") revision.current = cleared.revision;
    });
    setHistory(startHistory(EMPTY));
    setFace(0);
    setQuantity("1");
  };

  const statsLabel =
    type === "planeswalkers" ? t.loyalty : type === "battles" ? t.defense : t.fields.stats;
  const input = (key: "name" | "cost" | "typeText" | "stats" | "artist", placeholder = "") => (
    <label>
      <span>{key === "name" ? texts.name : key === "stats" ? statsLabel : t.fields[key]}</span>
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
    steps: [number, number, number],
    onChange: (value: number) => void,
    shown: string,
  ) => (
    <Range
      label={label}
      onChange={onChange}
      onFinish={finish}
      range={steps}
      shown={shown}
      value={value}
    />
  );
  const models = useCreationsStore((state) => state.creations)?.filter(({ scene }) => scene) ?? [];
  const [model, setModel] = useState("");
  const held = scene.layers.find(({ id }) => id === layer);
  /** Un calque verrouillé reste en place, et l'illustration derrière lui aussi. */
  const canDrag = held ? !held.isLocked : bitmap !== null;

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
    ...(report && !report.isReadable ? [t.warnings.contrast] : []),
    ...(failed ? [t.warnings.font] : []),
    ...(draftState === "failed" ? [t.warnings.draft] : []),
  ];

  return (
    <form
      className={styles.editor}
      data-dragging={isDropping || undefined}
      noValidate
      onDragLeave={() => setDropping(false)}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDropping(true);
      }}
      onDrop={(event) => {
        setDropping(false);
        const dropped = event.dataTransfer.files[0];
        if (!dropped) return;
        event.preventDefault();
        void chooseArt(dropped);
      }}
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
          data-draggable={canDrag || undefined}
          height={SCENE_SIZE.height * PREVIEW}
          onPointerCancel={endDrag}
          onPointerDown={(event) => {
            if (!canDrag) return;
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
          <button onClick={() => void exportCard()} title={t.exportHint} type="button">
            <ActionIcon action="export" />
            {t.export}
          </button>
          <LargeView
            draw={() => renderScene(scene, art, { type: typeLabel, notice })}
            label={t.preview(scene.name)}
          />
        </div>
        {draftState === "conflict" && (
          <div className={styles.warnings} role="alert">
            <p>{t.conflict.text}</p>
            <div className={styles.actions}>
              <button onClick={() => void settleConflict(false)} type="button">
                {t.conflict.keep}
              </button>
              <button onClick={() => void settleConflict(true)} type="button">
                {t.conflict.take}
              </button>
            </div>
          </div>
        )}
        {warnings.length > 0 && (
          <ul aria-label={t.warnings.title} className={styles.warnings}>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
      </div>
      <div className={styles.fields}>
        {!oneFace && (
          <div className={styles.actions}>
            {back ? (
              <>
                <fieldset className={styles.choices}>
                  <legend className={styles.srOnly}>{t.face}</legend>
                  {([0, 1] as const).map((each) => (
                    <label key={each}>
                      <input
                        checked={isBack === (each === 1)}
                        name="face"
                        onChange={() => {
                          finish();
                          setFace(each);
                        }}
                        type="radio"
                      />
                      {each === 0 ? texts.front : texts.back}
                    </label>
                  ))}
                </fieldset>
                <button
                  onClick={() => {
                    update({ back: null }, "back");
                    finish();
                    setFace(0);
                  }}
                  type="button"
                >
                  <ActionIcon action="delete" />
                  {t.removeBack}
                </button>
              </>
            ) : (
              <button
                onClick={() => {
                  finish();
                  // Le verso part du même artiste et de la même présentation.
                  const { layout, veil, artist } = scene;
                  update(
                    { back: { scene: { ...EMPTY_SCENE, layout, veil, artist }, art: null } },
                    "back",
                  );
                  finish();
                  setFace(1);
                }}
                type="button"
              >
                <ActionIcon action="duplex" />
                {t.addBack}
              </button>
            )}
          </div>
        )}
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
          {!art && <span className={styles.hint}>{t.pasteHint}</span>}
        </div>
        {bitmap && (
          <>
            {range(
              t.zoom,
              scene.art.zoom,
              [MIN_ZOOM, MAX_ZOOM, 0.05],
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
        {models.length > 0 && (
          <label>
            <span>{t.style}</span>
            <select
              onBlur={() => {
                // Le choix est un geste, pas un lien : la même carte peut resservir.
                setModel("");
                finish();
              }}
              onChange={(event) => {
                const { value } = event.target;
                setModel(value);
                const source = models.find(({ id }) => id === value)?.scene;
                if (!source) return;
                setLayer(null);
                updateSide(
                  (side) => ({ scene: withStyle(side.scene, source, newCreationId) }),
                  "style",
                );
              }}
              value={model}
            >
              <option value="">{t.noStyle}</option>
              {models.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <fieldset className={styles.choices}>
          <legend>{t.layout}</legend>
          {SCENE_LAYOUTS.map((each) => (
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
          {(["auto", ...SCENE_COLORS, "custom"] as const).map((each) => (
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
        {scene.color === "custom" && (
          <>
            <ColorField
              color={scene.tint}
              label={t.tint}
              onChange={(tint) => set("tint", tint)}
              onFinish={finish}
            />
            <div className={styles.actions}>
              <Toggle
                checked={scene.secondTint !== null}
                icon="duplex"
                onChange={(isSplit) => {
                  // Une autre couleur d'emblée, tirée de la première : le partage se voit aussitôt.
                  const { tint } = scene;
                  set("secondTint", isSplit ? `#${tint.slice(3)}${tint.slice(1, 3)}` : null);
                  finish();
                }}
              >
                {t.split}
              </Toggle>
            </div>
            {scene.secondTint !== null && (
              <ColorField
                color={scene.secondTint}
                label={t.secondTint}
                onChange={(tint) => set("secondTint", tint)}
                onFinish={finish}
              />
            )}
          </>
        )}
        <div className={styles.actions}>
          <Toggle
            checked={scene.hasCrown}
            icon="crown"
            onChange={(hasCrown) => {
              set("hasCrown", hasCrown);
              finish();
            }}
          >
            {t.crown}
          </Toggle>
        </div>
        <fieldset className={styles.choices}>
          <legend>{t.rarity}</legend>
          {RARITIES.map((each) => (
            <label key={each}>
              <input
                checked={scene.rarity === each}
                name="rarity"
                onChange={() => {
                  set("rarity", each);
                  finish();
                }}
                type="radio"
              />
              {t.rarities[each]}
            </label>
          ))}
        </fieldset>
        {range(t.veil, scene.veil, [0, 100, 1], (veil) => set("veil", veil), `${scene.veil} %`)}
        {area("rules", 4)}
        <p className={styles.hint} id="rules-hint">
          {t.rulesHint} {type === "planeswalkers" && t.loyaltyHint}
        </p>
        {area("flavor", 2)}
        <div className={styles.pair}>
          {input("artist")}
          {input("stats", type === "planeswalkers" || type === "battles" ? "4" : "3/3")}
        </div>
      </div>
      <div className={`${styles.fields} ${styles.extras}`}>
        <LayerPanel
          key={face}
          layers={scene.layers}
          onChange={(layers, gesture) =>
            updateSide((side) => ({ scene: { ...side.scene, layers } }), gesture)
          }
          onFileError={onFileError}
          onFinish={finish}
          onSelect={setLayer}
          selected={layer}
        />
      </div>
      <div className={styles.fields}>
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
