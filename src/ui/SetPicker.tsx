import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { type CardSet, searchSets } from "../domain/card-set.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./SetPicker.module.css";

type Props = {
  sets: CardSet[];
  /** Code de l'extension choisie ; vide pour toutes. */
  value: string;
  onChoose: (code: string) => void;
};

/** Une liste déroulante, avec une recherche dedans : la liste se réduit à chaque lettre. */
export function SetPicker({ sets, value, onChoose }: Props) {
  const texts = useTexts().duplicator.gallery.filters;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  /** Décalage qui garde le panneau dans la fenêtre. */
  const [shift, setShift] = useState(0);
  const chosen = sets.find(({ code }) => code === value);
  const found = searchSets(sets, query);
  // « Toutes » reste en tête tant que rien n'est écrit.
  const options: (CardSet | null)[] = query.trim() === "" ? [null, ...found] : found;

  // L'option visée au clavier reste visible dans la liste.
  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  const show = () => {
    const left = root.current?.getBoundingClientRect().left ?? 0;
    const edge = root.current?.closest("details")?.getBoundingClientRect().right ?? 0;
    // La même largeur que dans la feuille de style : 19 rem, ou 80 % d'un petit écran.
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const width = Math.min(19 * rem, 0.8 * window.innerWidth);
    setShift(Math.min(0, edge - left - width));
    setQuery("");
    setActive(chosen ? sets.indexOf(chosen) + 1 : 0);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const choose = (set: CardSet | null) => {
    onChoose(set?.code ?? "");
    close();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const last = options.length - 1;
    const next = { ArrowDown: active + 1, ArrowUp: active - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setActive(next > last ? 0 : next < 0 ? Math.max(last, 0) : next);
    } else if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      const option = options[active];
      if (option !== undefined) choose(option);
    } else if (event.key === "Escape") {
      // Ferme la liste, pas la fenêtre.
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: on y écoute seulement le départ du focus.
    <div
      className={styles.picker}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      ref={root}
    >
      <span id={`${id}-label`}>{texts.set}</span>
      <button
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-labelledby={`${id}-label ${id}-value`}
        className={styles.button}
        onClick={() => (open ? close() : show())}
        ref={button}
        type="button"
      >
        <span className={styles.value} id={`${id}-value`}>
          {value === "" ? texts.all : (chosen?.name ?? "") || value}
        </span>
        <span aria-hidden="true" className={styles.arrow} />
      </button>
      {open && (
        <div className={styles.panel} style={{ left: shift }}>
          <input
            aria-activedescendant={options.length > 0 ? `${id}-${active}` : undefined}
            aria-autocomplete="list"
            aria-controls={`${id}-list`}
            aria-expanded
            aria-label={texts.setSearch}
            autoComplete="off"
            // biome-ignore lint/a11y/noAutofocus: la personne vient d'ouvrir cette liste pour y écrire.
            autoFocus
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={texts.setSearch}
            role="combobox"
            type="text"
            value={query}
          />
          <div aria-label={texts.set} className={styles.list} id={`${id}-list`} role="listbox">
            {options.map((option, index) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: le clavier passe par le champ de recherche.
              <div
                aria-selected={(option?.code ?? "") === value}
                className={styles.option}
                data-active={index === active || undefined}
                id={`${id}-${index}`}
                key={option?.code ?? ""}
                onClick={() => choose(option)}
                // Le champ garde le focus : la liste ne se ferme pas avant le clic.
                onMouseDown={(event) => event.preventDefault()}
                role="option"
                tabIndex={-1}
              >
                <span>{option ? option.name || option.code : texts.all}</span>
                {option && <small>{texts.setDetail(option.code, option.numbers.join(", "))}</small>}
              </div>
            ))}
          </div>
          {options.length === 0 && (
            <p className={styles.none} role="status">
              {texts.setNone}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
