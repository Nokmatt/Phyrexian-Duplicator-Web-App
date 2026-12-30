import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { projectStore } from "../adapters/project-store.ts";
import { snapshotFromState, useDeckStore } from "../app/deck-store.ts";
import {
  isEmptyDeck,
  type LibraryDeck,
  type LibrarySummary,
  MAX_DECK_NAME_LENGTH,
  MAX_EXPORT_CHARS,
  suggestedDeckNameFromText,
} from "../domain/project.ts";
import type { LibraryError } from "../i18n/fr.ts";
import { useLanguageStore, useTexts } from "../i18n/language.ts";
import styles from "./LibraryPage.module.css";

/** Délai laissé au navigateur pour lire le fichier avant de libérer sa mémoire. */
const RELEASE_DELAY_MS = 10_000;

type LoadState = LibrarySummary[] | "loading" | LibraryError;
type Message = { kind: "done" | "error"; text: string } | null;
/** Une seule question ouverte à la fois, sous le deck concerné. */
type Pending =
  | { kind: "rename"; id: string; name: string; duplicate: boolean }
  | { kind: "delete"; id: string }
  | { kind: "open"; deck: LibraryDeck }
  | { kind: "overwrite"; name: string }
  | null;

function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = `${name}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), RELEASE_DELAY_MS);
}

export function LibraryPage() {
  const texts = useTexts().library;
  const language = useLanguageStore((state) => state.language);
  const router = useRouter();
  const loadProject = useDeckStore((state) => state.loadProject);
  const [decks, setDecks] = useState<LoadState>("loading");
  const [name, setName] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const [pending, setPending] = useState<Pending>(null);

  const refresh = useCallback(async () => {
    const result = await projectStore.listDecks();
    setDecks(result.kind === "ok" ? result.decks : result.kind);
  }, []);

  useEffect(() => {
    void (async () => {
      // Après un rechargement, le deck en cours est encore dans le stockage.
      await loadProject();
      const suggested = suggestedDeckNameFromText(useDeckStore.getState().text);
      setName((current) => current || suggested);
      await refresh();
    })();
  }, [loadProject, refresh]);

  const fail = (reason: LibraryError) => setMessage({ kind: "error", text: texts.errors[reason] });
  const succeed = async (text: string) => {
    setPending(null);
    setMessage({ kind: "done", text });
    await refresh();
  };

  async function saveCurrent(deckName: string, overwrite: boolean) {
    await loadProject();
    const snapshot = snapshotFromState(useDeckStore.getState());
    if (isEmptyDeck(snapshot)) {
      setMessage({ kind: "error", text: texts.nothingToSave });
      return;
    }
    const result = await projectStore.saveNamed(deckName, snapshot, { overwrite });
    if (result.ok) await succeed(texts.saved);
    else if (result.reason === "duplicate")
      setPending({ kind: "overwrite", name: deckName.trim() });
    else fail(result.reason);
  }

  async function open(deck: LibraryDeck) {
    useDeckStore.getState().openDeck(deck.snapshot);
    await router.navigate({ to: "/" });
  }

  async function askToOpen(id: string) {
    const result = await projectStore.getDeck(id);
    if (result.kind !== "ok") return fail(result.kind);
    const current = snapshotFromState(useDeckStore.getState());
    if (isEmptyDeck(current) || (await projectStore.isInLibrary(current))) await open(result.deck);
    else setPending({ kind: "open", deck: result.deck });
  }

  async function rename(id: string, newName: string, overwrite: boolean) {
    const result = await projectStore.renameDeck(id, newName, { overwrite });
    if (result.ok) await succeed(texts.renamed);
    else if (result.reason === "duplicate")
      setPending({ kind: "rename", id, name: newName, duplicate: true });
    else fail(result.reason);
  }

  async function duplicate(id: string) {
    const result = await projectStore.duplicateDeck(id, texts.copyWord);
    if (result.ok) await succeed(texts.duplicated(result.name));
    else fail(result.reason);
  }

  async function remove(id: string) {
    const result = await projectStore.deleteDeck(id);
    if (result.ok) await succeed(texts.deleted);
    else fail(result.reason);
  }

  async function exportDeck(id: string, deckName: string) {
    const result = await projectStore.exportDeck(id);
    if (result.ok) download(deckName, result.text);
    else fail(result.reason);
  }

  async function importFile(file: File) {
    // Un caractère prend jusqu'à 3 octets : au-delà, inutile de lire le fichier.
    if (file.size > MAX_EXPORT_CHARS * 3) return fail("tooLarge");
    let text: string;
    try {
      text = await file.text();
    } catch {
      return fail("invalid");
    }
    const result = await projectStore.importDeck(text, texts.copyWord);
    if (result.ok) await succeed(texts.imported(result.name));
    else fail(result.reason);
  }

  const cancel = () => setPending(null);

  return (
    <div className={styles.page}>
      <div className={styles.tools}>
        <section aria-labelledby="save-current" className={styles.panel}>
          <h2 id="save-current">{texts.saveCurrent}</h2>
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              void saveCurrent(name, false);
            }}
          >
            <label htmlFor="deck-name">{texts.nameLabel}</label>
            <input
              aria-describedby="deck-name-hint"
              id="deck-name"
              maxLength={MAX_DECK_NAME_LENGTH}
              onChange={(event) => {
                setName(event.target.value);
                if (pending?.kind === "overwrite") cancel();
              }}
              value={name}
            />
            <p className={styles.hint} id="deck-name-hint">
              {texts.nameHint}
            </p>
            <button data-variant="primary" type="submit">
              {texts.save}
            </button>
          </form>
          {pending?.kind === "overwrite" && (
            <Confirm
              onCancel={cancel}
              onConfirm={() => void saveCurrent(pending.name, true)}
              text={texts.duplicatePrompt(pending.name)}
            />
          )}
        </section>

        <section aria-labelledby="import" className={styles.panel}>
          <h2 id="import">{texts.import}</h2>
          <input
            accept=".json,application/json"
            aria-describedby="import-hint"
            aria-labelledby="import"
            className={styles.file}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = "";
            }}
            type="file"
          />
          <p className={styles.hint} id="import-hint">
            {texts.importHint}
          </p>
        </section>
      </div>

      <p className={styles.message} data-kind={message?.kind} role="status">
        {message?.text}
      </p>

      {decks === "loading" ? (
        <p className={styles.empty}>{texts.loading}</p>
      ) : typeof decks === "string" ? (
        <p className={styles.error} role="alert">
          {texts.errors[decks]}
        </p>
      ) : decks.length === 0 ? (
        <p className={styles.empty}>{texts.empty}</p>
      ) : (
        <ul className={styles.decks}>
          {decks.map((deck) => {
            const deckName = deck.name ?? texts.corrupt;
            return (
              <li className={styles.deck} key={deck.id}>
                <h2>{deckName}</h2>
                <p className={styles.hint}>
                  {deck.corrupt
                    ? texts.corruptSaved
                    : deck.savedAt
                      ? new Date(deck.savedAt).toLocaleString(language)
                      : texts.unknownDate}
                </p>
                <div className={styles.actions}>
                  {!deck.corrupt && (
                    <>
                      <button onClick={() => void askToOpen(deck.id)} type="button">
                        {texts.open}
                      </button>
                      <button
                        onClick={() =>
                          setPending({
                            kind: "rename",
                            id: deck.id,
                            name: deckName,
                            duplicate: false,
                          })
                        }
                        type="button"
                      >
                        {texts.rename}
                      </button>
                      <button onClick={() => void duplicate(deck.id)} type="button">
                        {texts.duplicate}
                      </button>
                      <button onClick={() => void exportDeck(deck.id, deckName)} type="button">
                        {texts.export}
                      </button>
                    </>
                  )}
                  <button onClick={() => setPending({ kind: "delete", id: deck.id })} type="button">
                    {texts.delete}
                  </button>
                </div>
                {pending?.kind === "rename" && pending.id === deck.id && (
                  <>
                    <RenameForm
                      label={texts.renameLabel(deckName)}
                      name={pending.name}
                      onChange={(newName) =>
                        setPending({ ...pending, name: newName, duplicate: false })
                      }
                      onSubmit={() => void rename(deck.id, pending.name, false)}
                      submitLabel={texts.rename}
                    />
                    {pending.duplicate && (
                      <Confirm
                        onCancel={cancel}
                        onConfirm={() => void rename(deck.id, pending.name, true)}
                        text={texts.duplicatePrompt(pending.name.trim())}
                      />
                    )}
                  </>
                )}
                {pending?.kind === "open" && pending.deck.id === deck.id && (
                  <Confirm
                    onCancel={cancel}
                    onConfirm={() => void open(pending.deck)}
                    text={texts.openPrompt}
                  />
                )}
                {pending?.kind === "delete" && pending.id === deck.id && (
                  <Confirm
                    onCancel={cancel}
                    onConfirm={() => void remove(deck.id)}
                    text={texts.deletePrompt(deckName)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Le focus entre à l'ouverture, puis revient d'où il venait. */
function useBorrowedFocus<Element extends HTMLElement>() {
  const target = useRef<Element>(null);
  useEffect(() => {
    const previous = document.activeElement;
    target.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return target;
}

type ConfirmProps = { text: string; onConfirm: () => void; onCancel: () => void };
function Confirm({ text, onConfirm, onCancel }: ConfirmProps) {
  const texts = useTexts().library;
  // « Annuler » d'abord : une touche Entrée de trop ne supprime rien.
  const cancelButton = useBorrowedFocus<HTMLButtonElement>();
  return (
    <div className={styles.confirm} role="alert">
      <p>{text}</p>
      <div className={styles.actions}>
        <button onClick={onConfirm} type="button">
          {texts.confirm}
        </button>
        <button onClick={onCancel} ref={cancelButton} type="button">
          {texts.cancel}
        </button>
      </div>
    </div>
  );
}

type RenameFormProps = {
  label: string;
  name: string;
  submitLabel: string;
  onChange: (name: string) => void;
  onSubmit: () => void;
};
function RenameForm({ label, name, submitLabel, onChange, onSubmit }: RenameFormProps) {
  const input = useBorrowedFocus<HTMLInputElement>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form className={styles.form} onSubmit={submit}>
      <label htmlFor="rename-deck">{label}</label>
      <input
        id="rename-deck"
        maxLength={MAX_DECK_NAME_LENGTH}
        onChange={(event) => onChange(event.target.value)}
        ref={input}
        value={name}
      />
      <button type="submit">{submitLabel}</button>
    </form>
  );
}
