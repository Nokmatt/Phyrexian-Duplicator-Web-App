import { useRouter } from "@tanstack/react-router";
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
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
import { useTexts } from "../i18n/language.ts";
import { type DeckAction, DeckRow } from "./DeckRow.tsx";
import { ActionIcon } from "./icons.tsx";
import styles from "./LibraryPage.module.css";
import { LoadingBar } from "./LoadingBar.tsx";
import { PageTitle } from "./PageTitle.tsx";
import { SectionHeading } from "./SectionHeading.tsx";

/** Délai laissé au navigateur pour lire le fichier avant de libérer sa mémoire. */
const RELEASE_DELAY_MS = 10_000;

type LoadState = LibrarySummary[] | "loading" | LibraryError;
type Message = { kind: "done" | "error"; text: string } | null;
/** Une seule question ouverte à la fois, sous le bouton ou le deck concerné. */
type Pending =
  | { kind: "save" }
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
  const router = useRouter();
  const loadProject = useDeckStore((state) => state.loadProject);
  const [decks, setDecks] = useState<LoadState>("loading");
  const [name, setName] = useState("");
  const [message, setMessage] = useState<Message>(null);
  const [pending, setPending] = useState<Pending>(null);
  const fileInput = useRef<HTMLInputElement>(null);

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

  function act(deck: LibrarySummary, action: DeckAction) {
    const { id } = deck;
    const deckName = deck.name ?? texts.corrupt;
    if (action === "rename") setPending({ kind: "rename", id, name: deckName, duplicate: false });
    else if (action === "duplicate") void duplicate(id);
    else if (action === "export") void exportDeck(id, deckName);
    else setPending({ kind: "delete", id });
  }

  /** Ce qui s'ouvre sous un deck : renommer, remplacer le deck en cours ou supprimer. */
  function sheetOf(deck: LibrarySummary) {
    if (pending?.kind === "rename" && pending.id === deck.id)
      return pending.duplicate ? (
        <Confirm
          onCancel={cancel}
          onConfirm={() => void rename(deck.id, pending.name, true)}
          text={texts.duplicatePrompt(pending.name.trim())}
        />
      ) : (
        <NameForm
          label={texts.renameLabel(deck.name ?? "")}
          name={pending.name}
          onCancel={cancel}
          onChange={(newName) => setPending({ ...pending, name: newName })}
          onSubmit={() => void rename(deck.id, pending.name, false)}
          submitLabel={texts.rename}
        />
      );
    if (pending?.kind === "open" && pending.deck.id === deck.id)
      return (
        <Confirm
          onCancel={cancel}
          onConfirm={() => void open(pending.deck)}
          text={texts.openPrompt}
        />
      );
    if (pending?.kind === "delete" && pending.id === deck.id)
      return (
        <Confirm
          onCancel={cancel}
          onConfirm={() => void remove(deck.id)}
          text={texts.deletePrompt(deck.name ?? texts.corrupt)}
        />
      );
    return null;
  }

  return (
    <>
      <PageTitle slogan={texts.slogan} title={texts.title} tool="decks">
        <div className={styles.tools}>
          <button onClick={() => fileInput.current?.click()} type="button">
            <ActionIcon action="import" />
            {texts.import}
          </button>
          <input
            accept=".json,application/json"
            className={styles.file}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = "";
            }}
            ref={fileInput}
            type="file"
          />
          {/* Un seul bouton rouge à la fois : celui de la question ouverte passe devant. */}
          <button
            aria-expanded={pending?.kind === "save"}
            data-variant={pending ? undefined : "primary"}
            onClick={() => {
              setMessage(null);
              setPending({ kind: "save" });
            }}
            type="button"
          >
            <ActionIcon action="save" />
            {texts.saveCurrent}
          </button>
        </div>
      </PageTitle>

      {pending?.kind === "save" && (
        <div className={styles.save}>
          <NameForm
            label={texts.nameLabel}
            name={name}
            onCancel={cancel}
            onChange={setName}
            onSubmit={() => void saveCurrent(name, false)}
            submitLabel={texts.save}
          />
        </div>
      )}
      {pending?.kind === "overwrite" && (
        <div className={styles.save}>
          <Confirm
            onCancel={cancel}
            onConfirm={() => void saveCurrent(pending.name, true)}
            text={texts.duplicatePrompt(pending.name)}
          />
        </div>
      )}

      <p className={styles.message} data-kind={message?.kind} role="status">
        {message?.text}
      </p>

      <SectionHeading title={texts.shelf}>
        {Array.isArray(decks) && decks.length > 0 && (
          <span className={styles.count}>{texts.deckCount(decks.length)}</span>
        )}
      </SectionHeading>
      {decks === "loading" ? (
        <>
          <p className={styles.count}>{texts.loading}</p>
          <LoadingBar label={texts.loading} />
        </>
      ) : typeof decks === "string" ? (
        <p className={styles.error} role="alert">
          {texts.errors[decks]}
        </p>
      ) : decks.length === 0 ? (
        <div className={styles.empty}>
          <img alt="" src="/logos/decks.webp" />
          <p>{texts.empty}</p>
          <p>{texts.emptyHint}</p>
        </div>
      ) : (
        <ul className={styles.decks}>
          {decks.map((deck) => (
            <DeckRow
              deck={deck}
              key={deck.id}
              onAction={(action) => act(deck, action)}
              onOpen={() => void askToOpen(deck.id)}
            >
              {sheetOf(deck)}
            </DeckRow>
          ))}
        </ul>
      )}
    </>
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

const closeOnEscape = (onCancel: () => void) => (event: KeyboardEvent) => {
  if (event.key === "Escape") onCancel();
};

type ConfirmProps = { text: string; onConfirm: () => void; onCancel: () => void };
function Confirm({ text, onConfirm, onCancel }: ConfirmProps) {
  const texts = useTexts().library;
  // « Annuler » d'abord : une touche Entrée de trop ne supprime rien.
  const cancelButton = useBorrowedFocus<HTMLButtonElement>();
  return (
    <div className={styles.sheet} onKeyDown={closeOnEscape(onCancel)} role="alert">
      <p>{text}</p>
      <button onClick={onCancel} ref={cancelButton} type="button">
        {texts.cancel}
      </button>
      <button data-variant="primary" onClick={onConfirm} type="button">
        {texts.confirm}
      </button>
    </div>
  );
}

type NameFormProps = {
  label: string;
  name: string;
  submitLabel: string;
  onChange: (name: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
};
function NameForm({ label, name, submitLabel, onChange, onSubmit, onCancel }: NameFormProps) {
  const texts = useTexts().library;
  const input = useBorrowedFocus<HTMLInputElement>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form className={styles.sheet} onKeyDown={closeOnEscape(onCancel)} onSubmit={submit}>
      <label htmlFor="deck-name">{label}</label>
      <input
        autoComplete="off"
        id="deck-name"
        maxLength={MAX_DECK_NAME_LENGTH}
        onChange={(event) => onChange(event.target.value)}
        ref={input}
        value={name}
      />
      <button onClick={onCancel} type="button">
        {texts.cancel}
      </button>
      <button data-variant="primary" type="submit">
        {submitLabel}
      </button>
    </form>
  );
}
