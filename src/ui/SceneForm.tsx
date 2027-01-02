import {
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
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
import type { Card } from "../domain/card.ts";
import { CREATION_TYPES, type CreationType } from "../domain/creation.ts";
import { dressScene } from "../domain/dress.ts";
import type { OnlyFace } from "../domain/faces.ts";
import { change, redo, settle, startHistory, undo } from "../domain/history.ts";
import { readCost } from "../domain/mana.ts";
import { changePart, isCopy, isPart, isPresent, type Part } from "../domain/parts.ts";
import { printDpi } from "../domain/resolution.ts";
import { asType } from "../domain/rule-form.ts";
import {
  ART_LIMITS,
  artOnCard,
  artResolution,
  cardName,
  EMPTY_SCENE,
  isOverArt,
  MAX_ZOOM,
  MIN_ZOOM,
  RARITIES,
  SCENE_COLORS,
  SCENE_LAYOUTS,
  SCENE_LIMITS,
  type Scene,
  SIDE_MARKS,
  withStyle,
} from "../domain/scene.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { CardBoard } from "./CardBoard.tsx";
import { CardSource, type CardTexts } from "./CardSource.tsx";
import { ColorField } from "./ColorField.tsx";
import { downloadFile } from "./download.ts";
import { EditionPicker } from "./EditionPicker.tsx";
import { EffectFields } from "./EffectFields.tsx";
import { ElementFields } from "./ElementFields.tsx";
import { Fold } from "./Fold.tsx";
import styles from "./IncubatorPage.module.css";
import type { SaveCard } from "./IncubatorPage.tsx";
import { ActionIcon } from "./icons.tsx";
import { LargeView } from "./LargeView.tsx";
import { LayerList } from "./LayerList.tsx";
import { usePastedImage } from "./pasted-image.ts";
import { Range } from "./Range.tsx";
import { FormChoice, RuleFields } from "./RuleFields.tsx";
import { type Place, SaveBar, type Target } from "./SaveBar.tsx";
import { Swatches } from "./Swatches.tsx";
import { SymbolPicker } from "./SymbolPicker.tsx";
import { Toggle } from "./Toggle.tsx";
import { TypeSelect } from "./TypeSelect.tsx";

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
  /** La vraie carte reprise : elle prête ses illustrations et ses textes. */
  source: Card | null;
  /** Sa face, quand une seule se refait. */
  sourceFace: OnlyFace;
  /** Une carte du deck se refait face par face. */
  oneFace: boolean;
  /** Ce que ce visuel peut devenir dans le deck, selon le nom de la carte. */
  targetOf: (name: string) => Target;
  onSave: SaveCard;
  /** La personne repart d'une carte vide. */
  onEmpty: () => void;
  onFileError: (failed: boolean) => void;
  /** La langue demandée pour le texte, et l'endroit de la page où elle se choisit. */
  isEnglish: boolean;
  onEnglish: (isEnglish: boolean) => void;
  languageSlot: HTMLElement | null;
  children: ReactNode;
};

/** L'éditeur : chaque réglage se voit aussitôt sur la carte, et s'annule. */
export function SceneForm({
  isBusy,
  initial,
  source,
  sourceFace,
  oneFace,
  targetOf,
  onSave,
  onEmpty,
  onFileError,
  isEnglish,
  onEnglish,
  languageSlot,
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
  const [isAll, setAll] = useState(true);
  /** L'élément choisi, sur la carte ou dans la liste. */
  const [selected, setSelected] = useState<string | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const [isDropping, setDropping] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [draftState, setDraftState] = useState<"saved" | "failed" | "conflict">("saved");
  const revision = useRef<string | undefined>(undefined);
  const writing = useRef(Promise.resolve());
  const pending = useRef<(() => void) | null>(null);

  const { type, back } = history.present;
  // « Annuler » peut retirer le verso affiché : le recto revient.
  const isBack = face === 1 && back !== null;
  const { scene, art } = isBack ? back : history.present;
  const bitmap = loaded && loaded.art === art ? loaded.image : null;
  const typeLabel = texts.types[type];
  /** Un essai au survol d'une liste : la carte le montre, et rien n'est encore changé. */
  const [preview, setPreview] = useState<((scene: Scene) => Scene) | null>(null);
  const drawn = useMemo(() => (preview ? preview(scene) : scene), [preview, scene]);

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
    loadSceneAssets(drawn).then(
      (assets) => {
        if (!active || !canvas.current) return;
        setReport(paintScene(canvas.current, drawn, bitmap, assets, labels));
        setFailed(false);
      },
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [drawn, bitmap, typeLabel, notice]);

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

  const chooseArt = async (chosen: Blob, artist?: string) => {
    try {
      if (chosen.size > MAX_ART_BYTES) throw new Error("Image trop lourde");
      (await createImageBitmap(chosen)).close();
      // Une nouvelle illustration repart centrée.
      updateSide(
        (side) => ({
          art: chosen,
          // Une nouvelle illustration se replace, et garde l'ambiance choisie.
          scene: {
            ...side.scene,
            art: {
              ...EMPTY_SCENE.art,
              ...(side.scene.art.effects && { effects: side.scene.art.effects }),
            },
            ...(artist !== undefined && { artist }),
          },
        }),
        "art-file",
      );
      finish();
      onFileError(false);
    } catch {
      onFileError(true);
    }
  };

  usePastedImage((image) => void chooseArt(image));

  const edit = (next: (scene: Scene) => Scene, gesture: string) =>
    updateSide((side) => ({ scene: next(side.scene) }), gesture);
  const act = (next: (scene: Scene) => Scene) => {
    finish();
    edit(next, "action");
    finish();
  };
  const select = (id: string | null) => {
    setSelected(id);
    // Les réglages de l'élément s'ouvrent en haut de leur colonne.
    controls.current?.scrollTo({ top: 0 });
  };
  /** Un double clic choisit l'élément, et mène au champ qui l'écrit. */
  const [wanted, setWanted] = useState<string | null>(null);
  const goTo = (id: string) => {
    select(id);
    setWanted(id);
  };
  useEffect(() => {
    if (!wanted) return;
    setWanted(null);
    controls.current
      ?.querySelector<HTMLElement>("section :is(input, textarea, select, fieldset button)")
      ?.focus({ preventScroll: true });
  }, [wanted]);
  const isKnown =
    selected !== null &&
    (isPart(selected)
      ? isPresent(scene, selected) && (!isCopy(selected) || selected in scene.parts)
      : scene.layers.some(({ id }) => id === selected));
  // Un clic à côté de la carte referme les réglages de l'élément choisi.
  useEffect(() => {
    if (!selected) return;
    const onPointerDown = ({ target }: PointerEvent) => {
      const isBeside =
        target instanceof Element &&
        !controls.current?.contains(target) &&
        !target.closest(
          "canvas, dialog, fieldset, button, a, input, select, textarea, label, summary, [role=listbox]",
        );
      if (isBeside) setSelected(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [selected]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented && selected) {
      if (!(event.target as Element).closest("[role=combobox], [role=listbox], select"))
        setSelected(null);
      return;
    }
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
      const name = cardName(history.present.scene) || texts.types[type];
      const typeLine = CREATION_TYPES[type];
      downloadFile(await cardFile({ name, typeLine, ...scenes }, images, arts), `${name}.json`);
      onFileError(false);
    } catch {
      onFileError(true);
    }
  };

  const save = async (place: Place) => {
    const isSaved = await onSave({
      name: cardName(history.present.scene),
      typeLine: CREATION_TYPES[type],
      place,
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
  const input = (
    key:
      | "name"
      | "secondName"
      | "otherFace"
      | "colorDot"
      | "cost"
      | "typeText"
      | "stats"
      | "artist",
    placeholder = "",
  ) => (
    <label data-part={key === "typeText" ? "type" : key}>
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
    <label data-part={key === "rules" ? "text" : undefined}>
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
    scale: number,
    limits: readonly [number, number],
  ) => (
    <Range
      limits={[...limits]}
      scale={scale}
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
  /** Une carte encore vide s'écrit d'abord : ses textes s'ouvrent d'emblée. */
  const [startsEmpty] = useState(!initial?.scene.rules && !initial?.scene.typeText);

  const placement = targetOf(cardName(history.present.scene));
  const dpi = bitmap ? printDpi(artResolution(bitmap, scene)) : null;
  const placedArt = bitmap ? artOnCard(bitmap, scene) : { width: 0, height: 0 };
  const warnings = [
    ...(readCost(scene.cost) === null ? [t.warnings.cost] : []),
    ...(report?.unknown.length ? [t.warnings.symbols(report.unknown.join(" "))] : []),
    ...(report
      ? (["name", "type", "text", "stats"] as const).flatMap((part) =>
          report.fits[part] ? [] : [t.warnings.tooLong[part]],
        )
      : []),
    ...(report && !report.isReadable ? [t.warnings.contrast] : []),
    ...(failed ? [t.warnings.font] : []),
    ...(draftState === "failed" ? [t.warnings.draft] : []),
  ];

  const sourceProps = {
    card: source,
    face: isBack ? (1 as const) : sourceFace,
    name: cardName(scene),
    onArt: (image: Blob, artist: string) =>
      void chooseArt(image, artist.slice(0, SCENE_LIMITS.artist)),
    onTexts: ({ name, typeText, rules, flavor }: CardTexts) =>
      act((side) => ({
        ...side,
        // Le titre choisi reste : c'est le vrai nom qui change de langue.
        [side.secondName ? "secondName" : "name"]: name.slice(0, SCENE_LIMITS.name),
        typeText: typeText.slice(0, SCENE_LIMITS.typeText),
        rules: rules.slice(0, SCENE_LIMITS.rules),
        flavor: flavor.slice(0, SCENE_LIMITS.flavor),
      })),
  };

  const artBlock = (
    <section aria-labelledby="art-title" className={styles.artBlock} data-part="art">
      <h3 id="art-title">{t.artTitle}</h3>
      <div className={styles.artButtons}>
        <button className={styles.artButton} onClick={() => file.current?.click()} type="button">
          <ActionIcon action="import" />
          {art ? t.changeArt : t.chooseArt}
        </button>
        <CardSource {...sourceProps} kind="arts" />
      </div>
      {bitmap && dpi !== null && (
        <div className={styles.artSizes}>
          <strong>{t.artDpi(dpi)}</strong>
          <span>{t.artFile(bitmap.width, bitmap.height)}</span>
          <span>{t.artPlaced(placedArt.width, placedArt.height)}</span>
        </div>
      )}
      {!art && <span className={styles.hint}>{t.pasteHint}</span>}
    </section>
  );
  const artPlace = bitmap && (
    <>
      {range(
        t.zoom,
        scene.art.zoom,
        [MIN_ZOOM, MAX_ZOOM, 0.05],
        (zoom) => set("art", { ...scene.art, zoom }),
        `${Math.round(scene.art.zoom * 100)} %`,
        100,
        ART_LIMITS.zoom,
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
              100,
              ART_LIMITS.place,
            )}
          </Fragment>
        ))}
      </div>
    </>
  );
  const languages =
    languageSlot &&
    createPortal(
      <CardSource {...sourceProps} isEnglish={isEnglish} kind="texts" onEnglish={onEnglish} />,
      languageSlot,
    );
  const sideFields = (
    <>
      <label data-part="sideMark">
        <span>{t.sideMark}</span>
        <select
          onChange={(event) => {
            set("sideMark", SIDE_MARKS.find((each) => each === event.target.value) ?? null);
            finish();
          }}
          value={scene.sideMark ?? ""}
        >
          <option value="">{t.noSide}</option>
          {SIDE_MARKS.map((each) => (
            <option key={each} value={each}>
              {t.sideMarks[each]}
            </option>
          ))}
        </select>
      </label>

      {scene.sideMark !== null && (
        <div className={styles.pair}>
          {input("otherFace", "4/4")}
          {input("colorDot", "WUBRG")}
        </div>
      )}
    </>
  );
  const typeChoice = (
    <TypeSelect
      onChange={(next) => {
        finish();
        // Un seul geste : le type, et la présentation qui va avec.
        updateSide((side) => ({ scene: asType(side.scene, type, next, isEnglish) }), "type");
        update({ type: next }, `type ${face}`);
        finish();
      }}
      type={type}
    />
  );
  const formChoice = <FormChoice isEnglish={isEnglish} onAction={act} scene={scene} type={type} />;
  const typeFields = (
    <>
      <div className={styles.pair}>
        {typeChoice}
        {input("typeText", typeLabel)}
      </div>
      {formChoice}
    </>
  );
  const rulesFields = (
    <>
      <RuleFields
        isEnglish={isEnglish}
        onAction={act}
        onFinish={finish}
        onRules={(rules) => set("rules", rules)}
        scene={scene}
        type={type}
      >
        {area("rules", 4)}
        <p className={styles.hint} id="rules-hint">
          {t.rulesHint} {type === "planeswalkers" && t.loyaltyHint}
        </p>
      </RuleFields>
      {area("flavor", 2)}
    </>
  );
  const statsField = input("stats", type === "planeswalkers" || type === "battles" ? "4" : "3/3");
  const colorFields = (
    <>
      <fieldset className={styles.choices} data-part="border frame line nameBar typeBar">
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
          <Swatches
            color={scene.tint}
            onChange={(tint) => tint && set("tint", tint)}
            onFinish={finish}
          />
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
            <Swatches
              color={scene.secondTint}
              onChange={(tint) => tint && set("secondTint", tint)}
              onFinish={finish}
            />
          )}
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
    </>
  );
  const crownField = (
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
  );
  const rarityField = (
    <fieldset className={styles.choices} data-part="symbol">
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
  );
  const veilField = (
    <div data-part="textBox">
      {range(
        t.veil,
        scene.veil,
        [0, 100, 1],
        (veil) => set("veil", veil),
        `${scene.veil} %`,
        1,
        [0, 100],
      )}
    </div>
  );
  /** Ce qui, dans la carte, ne règle que l'élément choisi. */
  const contentOf = (part: Part): ReactNode => {
    switch (part) {
      case "art":
        return (
          <>
            {artBlock}
            {artPlace}
            {bitmap && (
              <EffectFields
                effects={scene.art.effects ?? {}}
                onChange={(effects) => set("art", { ...scene.art, effects })}
                onFinish={finish}
              />
            )}
          </>
        );
      case "name":
        return input("name");
      case "secondName":
      case "secondBar":
        return input("secondName");
      case "cost":
        return input("cost", "2RR");
      case "type":
        return typeFields;
      case "text":
        return (
          <>
            {formChoice}
            {rulesFields}
          </>
        );
      case "textBox":
        return veilField;
      case "stats":
      case "statsBox":
        return statsField;
      case "artist":
        return input("artist");
      case "symbol":
        return rarityField;
      case "sideMark":
      case "otherFace":
      case "colorDot":
        return sideFields;
      case "frame":
      case "line":
        return colorFields;
      default:
        return null;
    }
  };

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
        void save(placement ? { kind: "replace", isAll } : { kind: "add", quantity });
      }}
    >
      {languages}
      <div className={styles.workbench}>
        <CardBoard
          art={bitmap}
          canvas={canvas}
          label={t.preview(scene.name)}
          onContent={goTo}
          onDrag={(next) => edit(next, "drag")}
          onFinish={finish}
          onSelect={select}
          placed={report?.placed ?? []}
          scene={scene}
          selected={selected}
        />
        <div className={styles.under}>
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
              onClick={() => {
                setHistory((now) => settle(change(settle(now), { ...EMPTY }, "empty")));
                setSelected(null);
                onEmpty();
              }}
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
        <LayerList
          key={face}
          onAction={act}
          onFileError={onFileError}
          onSelect={select}
          scene={scene}
          selected={selected}
        />
      </div>
      <div className={`${styles.fields} ${styles.controls}`} ref={controls}>
        {selected !== null && isKnown ? (
          <ElementFields
            content={contentOf}
            onAction={act}
            onChange={edit}
            onFinish={finish}
            onPreview={(next) => setPreview(() => next)}
            onSelect={select}
            scene={scene}
            selected={selected}
          />
        ) : (
          <>
            <p className={styles.hint}>{texts.layers.pick}</p>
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
                              setSelected(null);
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
                        const front = { ...history.present.scene, sideMark: null, otherFace: "" };
                        update({ scene: front, back: null }, "back");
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
                      const back = {
                        ...EMPTY_SCENE,
                        layout,
                        veil,
                        artist,
                        sideMark: "back",
                      } as const;
                      // Une vraie carte double face le montre près de son nom.
                      const sideMark = scene.sideMark ?? "triangle";
                      update(
                        { scene: { ...scene, sideMark }, back: { scene: back, art: null } },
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
            {typeChoice}
            {formChoice}
            <EditionPicker
              label={texts.editions.card}
              none={texts.editions.today}
              onChoose={(edition) => act((side) => dressScene(side, edition))}
              value={scene.set}
            />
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
            {scene.era === "2015" && !isOverArt(scene) && (
              <div className={styles.actions}>
                <Toggle
                  checked={scene.isInverted}
                  icon="fullArt"
                  onChange={(isInverted) => {
                    set("isInverted", isInverted);
                    finish();
                  }}
                >
                  {t.inverted}
                </Toggle>
              </div>
            )}
            {scene.layout === "fullArt" && (
              <div className={styles.actions}>
                <Toggle
                  checked={scene.isBorderless}
                  icon="fullArt"
                  onChange={(isBorderless) => {
                    set("isBorderless", isBorderless);
                    finish();
                  }}
                >
                  {t.borderless}
                </Toggle>
              </div>
            )}

            {artBlock}
            <Fold id="texts" openAtFirst={startsEmpty} title={t.allTexts}>
              <div className={styles.heading}>
                {input("name")}
                {input("cost", "2RR")}
              </div>
              {input("secondName")}
              {input("typeText", typeLabel)}
              {rulesFields}
              <div className={styles.pair}>
                {input("artist")}
                {statsField}
              </div>
              {sideFields}
            </Fold>
            <Fold id="finish" title={t.finish}>
              {colorFields}
              {crownField}
              {rarityField}
              <SymbolPicker
                onChoose={(set) =>
                  act((side) => changePart(side, "symbol", { set, isRemoved: false }))
                }
                scene={scene}
              />

              {veilField}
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
                      setSelected(null);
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
            </Fold>
          </>
        )}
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
      </div>
      <div className={`${styles.fields} ${styles.save}`}>
        <SaveBar
          isAll={isAll}
          isBusy={isBusy}
          onAll={setAll}
          onPlace={(place) => void save(place)}
          onQuantity={setQuantity}
          quantity={quantity}
          target={placement}
        >
          {children}
        </SaveBar>
      </div>
    </form>
  );
}
