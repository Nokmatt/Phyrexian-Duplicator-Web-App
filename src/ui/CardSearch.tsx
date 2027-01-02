import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { type NamedCard, searchCards } from "../adapters/card-search.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import styles from "./CardSearch.module.css";

/** Le temps de finir un mot : Scryfall ne reçoit pas une demande par lettre. */
const TYPING_MS = 350;
const MIN_LETTERS = 3;

type Props = {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  onChoose: (card: NamedCard) => void;
  /** Ce qui ressemble au nom demandé, quand aucune carte ne le porte. */
  proposed: readonly NamedCard[];
};

/** Le nom d'une carte, et les cartes qui le portent, proposées à mesure qu'il s'écrit. */
export function CardSearch({ label, value, onChange, onChoose, proposed }: Props) {
  const t = useIncubatorTexts().from;
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<readonly NamedCard[]>([]);
  const [isOpen, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  /** Le texte vient de la personne, pas d'un choix dans la liste. */
  const [typed, setTyped] = useState("");

  useEffect(() => {
    if (typed.trim().length < MIN_LETTERS) return setFound([]);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchCards(typed, { signal: controller.signal })
        .then((cards) => {
          setFound(cards);
          setActive(-1);
        })
        // Sans réponse, le nom écrit en entier marche encore.
        .catch(() => {});
    }, TYPING_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [typed]);
  useEffect(() => {
    if (proposed.length === 0) return;
    setFound(proposed);
    setOpen(true);
    field.current?.focus();
  }, [proposed]);

  const isShown = isOpen && found.length > 0;
  const choose = (card: NamedCard) => {
    setOpen(false);
    setTyped("");
    onChoose(card);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Le nom écrit en entier part tel quel : les propositions en route ne servent plus.
    if (event.key === "Enter" && !(isShown && found[active])) {
      setOpen(false);
      return setTyped("");
    }
    if (!isShown) return;
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const card = found[active];
    if (move) {
      event.preventDefault();
      setActive((active + move + found.length + (active < 0 && move < 0 ? 1 : 0)) % found.length);
    } else if (event.key === "Enter" && card) {
      event.preventDefault();
      choose(card);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: on y écoute seulement le départ du focus.
    <div
      className={styles.search}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={`${id}-field`}>{label ?? t.label}</label>
      <input
        aria-activedescendant={isShown && active >= 0 ? `${id}-${active}` : undefined}
        aria-autocomplete="list"
        aria-controls={`${id}-list`}
        aria-expanded={isShown}
        autoComplete="off"
        id={`${id}-field`}
        maxLength={200}
        onChange={(event) => {
          onChange(event.target.value);
          setTyped(event.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        placeholder={t.placeholder}
        ref={field}
        role="combobox"
        spellCheck={false}
        value={value}
      />
      <div
        aria-label={t.found}
        className={styles.list}
        hidden={!isShown}
        id={`${id}-list`}
        // Le focus reste dans le champ, même en tirant la barre de défilement.
        onMouseDown={(event) => event.preventDefault()}
        role="listbox"
        tabIndex={-1}
      >
        {found.map((each, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: le clavier passe par le champ.
          <div
            aria-selected={index === active}
            className={styles.option}
            id={`${id}-${index}`}
            key={each.card.id}
            onClick={() => choose(each)}
            role="option"
            tabIndex={-1}
          >
            <img
              alt=""
              data-preview
              height={56}
              loading="lazy"
              src={each.card.faces[0]?.previewUrl.replace("/normal/", "/small/")}
              width={40}
            />
            <span>
              {each.name}
              {each.name !== each.card.name && <small>{each.card.name}</small>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
