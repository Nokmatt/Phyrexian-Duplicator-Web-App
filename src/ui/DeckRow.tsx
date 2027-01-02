import { Fragment, type ReactNode, useId, useRef } from "react";
import { sitePath } from "../adapters/site-path.ts";
import { useShownUrl } from "../app/creations-store.ts";
import type { LibrarySummary } from "../domain/project.ts";
import { useLanguageStore, useTexts } from "../i18n/language.ts";
import { ActionIcon, MoreIcon } from "./icons.tsx";
import styles from "./LibraryPage.module.css";
import { ManaCost } from "./ManaCost.tsx";

export type DeckAction = "rename" | "crown" | "duplicate" | "export" | "delete";
type Props = {
  deck: LibrarySummary;
  onOpen: () => void;
  onAction: (action: DeckAction) => void;
  /** Question ou champ ouvert sous ce deck. */
  children: ReactNode;
};

export function DeckRow({ deck, onOpen, onAction, children }: Props) {
  const texts = useTexts().library;
  const shownUrl = useShownUrl();
  const language = useLanguageStore((state) => state.language);
  const name = deck.name ?? texts.corrupt;
  const actions: DeckAction[] = deck.corrupt
    ? ["delete"]
    : ["rename", "crown", "duplicate", "export", "delete"];
  return (
    <li className={styles.deck}>
      <div aria-hidden="true" className={styles.cover}>
        {deck.covers.length > 0 ? (
          deck.covers.map((url) => <img alt="" key={url} loading="lazy" src={shownUrl(url)} />)
        ) : (
          <img alt="" className={styles.noCover} src={sitePath("logos/decks.webp")} />
        )}
      </div>
      <h3>{name}</h3>
      <p className={styles.count}>
        {deck.corrupt ? texts.corruptSaved : texts.count(deck.cards, deck.faces)}
        <ManaCost cost={deck.colors} />
      </p>
      {!deck.corrupt && (
        <>
          <p className={styles.date}>
            {deck.savedAt
              ? new Date(deck.savedAt).toLocaleString(language, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })
              : texts.unknownDate}
          </p>
          <button className={styles.open} onClick={onOpen} type="button">
            <ActionIcon action="open" />
            {texts.open}
          </button>
        </>
      )}
      <Menu actions={actions} deckName={name} onAction={onAction} />
      {children}
    </li>
  );
}

type MenuProps = {
  actions: DeckAction[];
  deckName: string;
  onAction: (action: DeckAction) => void;
};

/** Le navigateur ferme ce panneau avec Échap ou un clic ailleurs, et rend le focus au bouton. */
function Menu({ actions, deckName, onAction }: MenuProps) {
  const texts = useTexts().library;
  const { label } = useTexts().commander;
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  return (
    <div className={styles.menu}>
      <button
        aria-label={texts.moreActions(deckName)}
        className={styles.more}
        popoverTarget={id}
        type="button"
      >
        <MoreIcon />
      </button>
      <div className={styles.actions} id={id} popover="auto" ref={panel}>
        {actions.map((action, index) => (
          <Fragment key={action}>
            {action === "delete" && index > 0 && <hr />}
            <button
              data-action={action}
              onClick={() => {
                // Fermer d'abord : le focus revient au bouton « … », puis passe à la question.
                panel.current?.hidePopover();
                onAction(action);
              }}
              type="button"
            >
              <ActionIcon action={action} />
              {action === "crown" ? label : texts[action]}
            </button>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
