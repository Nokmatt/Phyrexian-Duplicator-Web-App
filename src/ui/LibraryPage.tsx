import { useRouter } from "@tanstack/react-router";
import {
  type FormEvent,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { projectStore } from "../adapters/project-store.ts";
import { sitePath } from "../adapters/site-path.ts";
import { useCreationsStore } from "../app/creations-store.ts";
import { snapshotFromState, useDeckStore } from "../app/deck-store.ts";
import { plain } from "../domain/arrange.ts";
import { markCommanders, withCommanders } from "../domain/commander.ts";
import { parseDecklist } from "../domain/decklist.ts";
import {
  deckKey,
  isEmptyDeck,
  type LibraryDeck,
  type LibrarySummary,
  MAX_DECK_NAME_LENGTH,
  matchesList,
  type SavedEntry,
  suggestedDeckNameFromText,
} from "../domain/project.ts";
import type { LibraryError } from "../i18n/fr.ts";
import { useTexts } from "../i18n/language.ts";
import arrange from "./ArrangeBar.module.css";
import { Confirm, closeOnEscape, useBorrowedFocus } from "./Confirm.tsx";
import { type DeckAction, DeckRow } from "./DeckRow.tsx";
import { downloadBlob, downloadFile } from "./download.ts";
import { ActionIcon } from "./icons.tsx";
import styles from "./LibraryPage.module.css";
import { LoadingBar } from "./LoadingBar.tsx";
import { PageTitle } from "./PageTitle.tsx";
import { SectionHeading } from "./SectionHeading.tsx";

/** À part : la page s'ouvre sans attendre cette liste. */
const CommanderPicker = lazy(async () => ({
  default: (await import("./CommanderPicker.tsx")).CommanderPicker,
}));

/** Sans `value`, la durée est inconnue. */
type Progress = (value: number | undefined, name: string) => void;

/** En dessous, tout se voit d'un coup d'œil : le champ de recherche ne ferait que gêner. */
const SEARCH_FROM = 6;
/** Un deck seul tient en 3 Mo : le reste est pour les images des cartes de la personne. */
const MAX_DECK_FILE_BYTES = 300_000_000;
/** L'application de bureau garde toutes les éditions de chaque carte : un deck y prend 70 Mo. */
const MAX_DESKTOP_FILE_BYTES = 250_000_000;

type LoadState = LibrarySummary[] | "loading" | LibraryError;
type Message = { kind: "done" | "error"; text: string } | null;
/** Une seule question ouverte à la fois, sous le bouton ou le deck concerné. */
type Pending =
  | { kind: "save" }
  | { kind: "rename"; id: string; name: string; duplicate: boolean }
  | { kind: "delete"; id: string }
  | { kind: "commander"; deck: LibraryDeck }
  | { kind: "open"; deck: LibraryDeck }
  | { kind: "overwrite"; name: string }
  | null;

export function LibraryPage() {
  const texts = useTexts().library;
  const router = useRouter();
  const commanderTexts = useTexts().commander;
  const loadProject = useDeckStore((state) => state.loadProject);
  const text = useDeckStore((state) => state.text);
  const entries = useDeckStore((state) => state.entries);
  const cards = cardsOf({ text, entries });
  const [decks, setDecks] = useState<LoadState>("loading");
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<"date" | "name">("date");
  const [message, setMessage] = useState<Message>(null);
  const [pending, setPending] = useState<Pending>(null);
  /** La sauvegarde ou l'import en cours, de 0 à 1. */
  const [work, setWork] = useState<{
    label: string;
    value: number | undefined;
    name: string;
  } | null>(null);
  const creations = useCreationsStore((state) => state.creations);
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
      // « Tout exporter » sert aussi à qui n'a que des cartes.
      if (!useCreationsStore.getState().creations) await useCreationsStore.getState().load();
    })();
  }, [loadProject, refresh]);

  const fail = (reason: LibraryError) => setMessage({ kind: "error", text: texts.errors[reason] });
  const succeed = async (text: string) => {
    setPending(null);
    // Le deck concerné doit se voir, même si la recherche le cachait.
    setQuery("");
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

  /** Le nom proposé suit le commandant, sauf si la personne en a écrit un autre. */
  function chooseCommanders(lines: number[]) {
    const before = suggestedDeckNameFromText(useDeckStore.getState().text);
    // Une liste pas encore préparée n'a que son texte.
    if (cards === entries) useDeckStore.getState().setCommanders(lines);
    else useDeckStore.getState().setText(markCommanders(text, lines));
    const suggested = suggestedDeckNameFromText(useDeckStore.getState().text);
    setName((current) => (current.trim() === "" || current === before ? suggested : current));
  }

  async function askCommander(id: string) {
    const result = await projectStore.getDeck(id);
    if (result.kind !== "ok") return fail(result.kind);
    setPending({ kind: "commander", deck: result.deck });
  }

  async function saveCommanders({ name: deckName, snapshot }: LibraryDeck, lines: number[]) {
    const current = useDeckStore.getState();
    // Le même deck est ouvert dans Duplicator : les deux restent pareils.
    if (deckKey(snapshotFromState(current)) === deckKey(snapshot)) current.setCommanders(lines);
    const own = cardsOf(snapshot);
    const marked = withCommanders({ text: snapshot.text, entries: own }, lines);
    const changed = {
      ...snapshot,
      text: marked.text,
      entries: own === snapshot.entries ? marked.entries : snapshot.entries,
    };
    const result = await projectStore.saveNamed(deckName, changed, { overwrite: true });
    if (result.ok) await succeed(commanderTexts.saved);
    else if (result.reason !== "duplicate") fail(result.reason);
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
    if (result.ok)
      downloadFile(
        await (await import("../adapters/creations.ts")).withCreations(result.text),
        `${deckName}.json`,
      );
    else fail(result.reason);
  }

  /** Montre l'avancement, et rend les boutons même si le travail échoue. */
  async function working(label: string, task: (show: Progress) => Promise<void>) {
    setMessage(null);
    setWork({ label, value: 0, name: "" });
    try {
      await task((value, current) => setWork({ label, value, name: current }));
    } catch {
      fail("unavailable");
    } finally {
      setWork(null);
    }
  }

  const exportAll = () =>
    working(texts.vault.saving, async (show) => {
      const { saveVault, vaultFileName } = await import("../adapters/vault-file.ts");
      const now = new Date();
      const result = await saveVault(now.toISOString(), show);
      if (result.kind !== "ok") return fail(result.kind);
      downloadBlob(result.file, vaultFileName(now));
      const current = snapshotFromState(useDeckStore.getState());
      const isKept = isEmptyDeck(current) || (await projectStore.isInLibrary(current));
      const parts = [
        texts.vault.saved(result.decks, result.cards),
        result.missing > 0 && texts.vault.missing(result.missing),
        !isKept && texts.vault.unsaved,
      ];
      setMessage({ kind: "done", text: parts.filter(Boolean).join(" ") });
    });

  const importVault = (file: File) =>
    working(texts.vault.restoring, async (show) => {
      const { restoreVault } = await import("../adapters/vault-file.ts");
      const result = await restoreVault(file, texts.copyWord, show);
      if (!("added" in result))
        return fail(result.kind === "invalid" ? "vaultInvalid" : result.kind);
      await useCreationsStore.getState().load();
      const { added, present } = result;
      const counts = `${texts.vault.added(added.decks, added.cards)} ${texts.vault.present(present.decks, present.cards)}`;
      await succeed(counts);
      if (result.kind === "partial")
        setMessage({ kind: "error", text: `${texts.vault.partial} ${counts}` });
    });

  const importDesktop = (file: File) =>
    working(texts.vault.restoring, async (show) => {
      if (file.size > MAX_DESKTOP_FILE_BYTES) return fail("desktopTooLarge");
      show(undefined, file.name);
      const { readDesktopDeck } = await import("../adapters/desktop-deck.ts");
      const read = readDesktopDeck(await file.text(), file.name, new Date().toISOString());
      if (read.kind !== "ok") return fail(read.kind);
      const result = await projectStore.importDeck(read.text, texts.copyWord);
      if (!result.ok) return fail(result.reason);
      const parts = [
        texts.imported(result.name),
        read.lost > 0 && texts.desktop.lost(read.lost),
        read.hasOwnBack && texts.desktop.back,
      ];
      await succeed(parts.filter(Boolean).join(" "));
    });

  async function importFile(file: File) {
    if (await (await import("../adapters/vault-file.ts")).isVaultFile(file))
      return importVault(file);
    if (await (await import("../adapters/desktop-deck.ts")).isDesktopDeck(file))
      return importDesktop(file);
    if (file.size > MAX_DECK_FILE_BYTES) return fail("tooLarge");
    let text: string;
    try {
      text = await file.text();
    } catch {
      return fail("invalid");
    }
    const { importCreations, splitDeckFile } = await import("../adapters/creations.ts");
    const { deck, creations } = splitDeckFile(text);
    const result = await projectStore.importDeck(deck, texts.copyWord);
    if (result.ok) {
      await importCreations(creations).catch(() => {});
      await useCreationsStore.getState().load();
      await succeed(texts.imported(result.name));
    } else fail(result.reason);
  }

  const cancel = () => setPending(null);

  const all = Array.isArray(decks) ? decks : [];
  const canSearch = all.length >= SEARCH_FROM;
  const isSearching = canSearch && plain(query) !== "";
  const nameOf = (deck: LibrarySummary) => deck.name ?? texts.corrupt;
  const found = isSearching
    ? all.filter((deck) => plain(nameOf(deck)).includes(plain(query)))
    : all;
  // La bibliothèque arrive déjà triée du plus récent au plus ancien.
  const shown =
    canSearch && order === "name"
      ? found.toSorted((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }))
      : found;

  function act(deck: LibrarySummary, action: DeckAction) {
    const { id } = deck;
    const deckName = deck.name ?? texts.corrupt;
    if (action === "rename") setPending({ kind: "rename", id, name: deckName, duplicate: false });
    else if (action === "crown") void askCommander(id);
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
    if (pending?.kind === "commander" && pending.deck.id === deck.id)
      return (
        // biome-ignore lint/a11y/noStaticElementInteractions: Échap ferme, comme pour les autres questions.
        <div className={styles.sheet} onKeyDown={closeOnEscape(cancel)}>
          <span className={styles.commander}>
            <Suspense fallback={null}>
              <CommanderPicker
                entries={cardsOf(pending.deck.snapshot)}
                onChoose={(lines) => void saveCommanders(pending.deck, lines)}
              />
            </Suspense>
          </span>
          <button onClick={cancel} type="button">
            {texts.cancel}
          </button>
        </div>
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
          <button disabled={work !== null} onClick={() => fileInput.current?.click()} type="button">
            <ActionIcon action="import" />
            {texts.import}
          </button>
          {(all.length > 0 || (creations ?? []).length > 0) && (
            <button disabled={work !== null} onClick={() => void exportAll()} type="button">
              <ActionIcon action="export" />
              {texts.vault.exportAll}
            </button>
          )}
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
          >
            {cards.length > 0 && (
              <span className={styles.commander}>
                <Suspense fallback={null}>
                  <CommanderPicker entries={cards} onChoose={chooseCommanders} />
                </Suspense>
              </span>
            )}
          </NameForm>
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

      {work && <LoadingBar detail={work.name} label={work.label} value={work.value} />}
      <p className={styles.message} data-kind={message?.kind} role="status">
        {message?.text}
      </p>

      <SectionHeading title={texts.shelf}>
        {all.length > 0 && (
          <span className={styles.count}>
            {isSearching ? texts.foundCount(shown.length, all.length) : texts.deckCount(all.length)}
          </span>
        )}
      </SectionHeading>
      {canSearch && (
        <div className={arrange.bar}>
          <input
            aria-label={texts.search}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={texts.searchPlaceholder}
            type="search"
            value={query}
          />
          <select
            aria-label={texts.order}
            onChange={(event) => setOrder(event.target.value === "name" ? "name" : "date")}
            value={order}
          >
            <option value="date">{texts.orders.date}</option>
            <option value="name">{texts.orders.name}</option>
          </select>
        </div>
      )}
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
          <img alt="" src={sitePath("logos/decks.webp")} />
          <p>{texts.empty}</p>
          <p>{texts.emptyHint}</p>
        </div>
      ) : shown.length === 0 ? (
        <div className={styles.empty}>
          <p>{texts.noneFound}</p>
          <button onClick={() => setQuery("")} type="button">
            {texts.clearSearch}
          </button>
        </div>
      ) : (
        <ul className={styles.decks}>
          {shown.map((deck) => (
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

/** Les cartes de cette liste ; une liste pas encore préparée n'a que ses lignes. */
const cardsOf = ({
  text,
  entries,
}: Pick<LibraryDeck["snapshot"], "text" | "entries">): SavedEntry[] =>
  matchesList(text, entries)
    ? entries
    : parseDecklist(text).entries.map((line) => ({ line, card: null, fallback: false }));

type NameFormProps = {
  children?: ReactNode;
  label: string;
  name: string;
  submitLabel: string;
  onChange: (name: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
};
function NameForm({
  children,
  label,
  name,
  submitLabel,
  onChange,
  onSubmit,
  onCancel,
}: NameFormProps) {
  const texts = useTexts().library;
  const input = useBorrowedFocus<HTMLInputElement>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form className={styles.sheet} onKeyDown={closeOnEscape(onCancel)} onSubmit={submit}>
      {children}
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
