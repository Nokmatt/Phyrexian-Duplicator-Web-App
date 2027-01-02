import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { loadCardFont } from "../adapters/scene-painter.ts";
import { CARD_FONTS, type CardFont, isCardFont } from "../domain/fonts.ts";
import { FONT_NAME } from "../domain/layers.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./SetPicker.module.css";

const OTHER = "*";
const NAMES = Object.keys(CARD_FONTS) as CardFont[];
const OPTIONS = ["", ...NAMES, OTHER];

/** La police d'un texte : une des nôtres, ou une de l'ordinateur écrite par son nom. */
export function FontField({
  font,
  disabled,
  onChange,
  onFinish,
  onPreview,
}: {
  font: string | null;
  disabled: boolean;
  onChange: (font: string | null) => void;
  onFinish: () => void;
  /** La police survolée, le temps du survol. Sans valeur : celle du texte revient. */
  onPreview: (font?: string | null) => void;
}) {
  const t = useIncubatorTexts().layers.letters;
  const isOwn = font !== null && !isCardFont(font);
  const [isOther, setOther] = useState(isOwn);
  const [typed, setTyped] = useState(isOwn ? font : "");
  useEffect(() => {
    setOther((open) => isOwn || (open && font === null));
    if (isOwn) setTyped(font);
  }, [font, isOwn]);

  const value = isOther ? OTHER : (font ?? "");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /** L'option que montre la carte en ce moment. */
  const aimed = useRef<number | null>(null);
  /** Ses propres lettres montrent chaque police : elles ne se chargent qu'à l'ouverture. */
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const labelOf = (name: string) =>
    name === OTHER ? t.otherFont : name === "" ? t.firstFont : name;

  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);
  // Quitter ces réglages, liste ouverte, rend aussi sa police au texte.
  const leave = useRef(onPreview);
  leave.current = onPreview;
  useEffect(() => () => leave.current(), []);

  const show = () => {
    setActive(OPTIONS.indexOf(value));
    setOpen(true);
    for (const name of NAMES)
      loadCardFont(name).then(
        () => setReady((now) => new Set(now).add(name)),
        () => undefined,
      );
  };
  const close = () => {
    setOpen(false);
    aimed.current = null;
    onPreview();
  };
  const aim = (index: number) => {
    aimed.current = index;
    setActive(index);
    const name = OPTIONS[index];
    onPreview(name === OTHER ? undefined : name || null);
  };
  const choose = (name: string) => {
    setOther(name === OTHER);
    onChange(name === OTHER || !name ? null : name);
    onFinish();
    close();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const { key } = event;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const last = OPTIONS.length - 1;
    const isLetter = /^\p{L}$/u.test(key);
    if (!open) {
      if (!["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) return;
      event.preventDefault();
      show();
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      choose(OPTIONS[active] ?? "");
    } else if (key === "Escape") {
      // Ferme la liste, et garde l'élément choisi.
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (isLetter) {
      const isNext = (name: string) => name.toLowerCase().startsWith(key.toLowerCase());
      const after = OPTIONS.findIndex((name, index) => index > active && isNext(name));
      const next = after >= 0 ? after : OPTIONS.findIndex(isNext);
      if (next >= 0) aim(next);
    } else {
      const next = {
        ArrowDown: Math.min(last, active + 1),
        ArrowUp: Math.max(0, active - 1),
        Home: 0,
        End: last,
      }[key];
      if (next === undefined) return;
      event.preventDefault();
      aim(next);
    }
  };

  return (
    <>
      <div className={styles.fonts}>
        <span id={`${id}-label`}>{t.font}</span>
        <button
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          aria-controls={`${id}-list`}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-labelledby={`${id}-label ${id}-value`}
          className={styles.button}
          disabled={disabled}
          onBlur={() => open && close()}
          onClick={() => (open ? close() : show())}
          onKeyDown={onKeyDown}
          role="combobox"
          type="button"
        >
          <span className={styles.value} id={`${id}-value`}>
            {labelOf(value)}
          </span>
          <span aria-hidden="true" className={styles.arrow} />
        </button>
        {open && (
          <div
            aria-label={t.font}
            className={`${styles.panel} ${styles.list}`}
            id={`${id}-list`}
            // Le focus reste sur le bouton, même en tirant la barre de défilement.
            onMouseDown={(event) => event.preventDefault()}
            onPointerLeave={() => {
              aimed.current = null;
              onPreview();
            }}
            role="listbox"
            tabIndex={-1}
          >
            {OPTIONS.map((name, index) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: le clavier passe par le bouton.
              <div
                aria-selected={name === value}
                className={styles.option}
                data-active={index === active || undefined}
                id={`${id}-${index}`}
                key={name}
                onClick={() => choose(name)}
                // Une souris immobile sous la liste qui s'ouvre ne choisit rien.
                onPointerMove={({ movementX, movementY }) => {
                  if ((movementX || movementY) && aimed.current !== index) aim(index);
                }}
                role="option"
                style={ready.has(name) ? { fontFamily: `"${name}"`, fontSize: "1.125rem" } : {}}
                tabIndex={-1}
              >
                {labelOf(name)}
              </div>
            ))}
          </div>
        )}
      </div>
      {isOther && (
        <label>
          <span>{t.fontName}</span>
          <input
            autoComplete="off"
            disabled={disabled}
            maxLength={60}
            onBlur={onFinish}
            onChange={({ target: { value } }) => {
              setTyped(value);
              const name = value.trim();
              if (FONT_NAME.test(name)) onChange(name);
            }}
            placeholder="Georgia"
            spellCheck={false}
            value={typed}
          />
        </label>
      )}
    </>
  );
}
