import { useRouter } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { Fragment, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { canReadMoxfield } from "../adapters/deck-links.ts";
import { type DeckEntry, isListChanged, useDeckStore } from "../app/deck-store.ts";
import { isPrinted, printedEntries } from "../app/pdf-store.ts";
import { deckProgress } from "../app/printings-queue.ts";
import { printingsQueue, usePrintingsStore } from "../app/printings-store.ts";
import { useViewStore } from "../app/view-store.ts";
import { useWorkshopStore } from "../app/workshop-store.ts";
import { arrange, type Order, searchDeck } from "../domain/arrange.ts";
import type { Card } from "../domain/card.ts";
import { type CardGroup, cardGroup } from "../domain/card-type.ts";
import { cardOfCopy, printRuns } from "../domain/copies.ts";
import { csvToDeckList, readDeckFile } from "../domain/deck-file.ts";
import { isDeckPreview, parseDeckLink } from "../domain/deck-link.ts";
import { type DeckProblem, misreadLine, parseDecklist } from "../domain/decklist.ts";
import { NO_FILTERS } from "../domain/printing.ts";
import { isPrintGroup } from "../domain/project.ts";
import { totalQuantity } from "../domain/quantity.ts";
import { SOURCE_NAMES } from "../domain/source.ts";
import { useTexts } from "../i18n/language.ts";
import { ArrangeBar } from "./ArrangeBar.tsx";
import { CardTile } from "./CardTile.tsx";
import { Confirm } from "./Confirm.tsx";
import { DeckSet } from "./DeckSet.tsx";
import styles from "./DuplicatorPage.module.css";
import { ExportPanel } from "./ExportPanel.tsx";
import { ActionIcon, ListIcon } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";
import { MoxfieldCopy, moxfieldUrl } from "./MoxfieldCopy.tsx";
import { RemoveCard } from "./RemoveCard.tsx";
import { SaveAlerts } from "./SaveStatus.tsx";
import { SectionHeading } from "./SectionHeading.tsx";
import { Toggle } from "./Toggle.tsx";
import { TypeFilters } from "./TypeFilters.tsx";
import { EditionsProgress, LinkProgress, PreparationProgress, SITE_NAMES } from "./WorkStatus.tsx";

/** À part : la page s'ouvre sans attendre la fenêtre des visuels. */
const loadGallery = () => import("./PrintingGallery.tsx");
const PrintingGallery = lazy(async () => ({ default: (await loadGallery()).PrintingGallery }));

/** Au-delà, la liste est à revoir, et chaque nom demanderait plusieurs lectures. */
const MOST_NEAR = 10;
const NearName = lazy(() => import("./NearName.tsx"));
const AddOfficial = lazy(() => import("./AddOfficial.tsx"));
const AddCard = lazy(async () => ({ default: (await import("./AddCard.tsx")).AddCard }));

/** À part : la page s'ouvre sans attendre cette liste. */
const CommanderPicker = lazy(async () => ({
  default: (await import("./CommanderPicker.tsx")).CommanderPicker,
}));

export function DuplicatorPage() {
  const texts = useTexts().duplicator;
  const [isReading, setReading] = useState(true);
  const { loadProject, listOpen, toggleList, resets } = useDeckStore();
  useEffect(() => {
    const timer = setTimeout(() => setReading(false), READING_LIMIT_MS);
    loadProject().finally(() => {
      clearTimeout(timer);
      setReading(false);
    });
    return () => clearTimeout(timer);
  }, [loadProject]);
  return (
    <div className={styles.page} data-list={listOpen ? "open" : "closed"}>
      <div className={styles.alerts}>
        <SaveAlerts />
      </div>
      <div className={styles.bar}>
        <PrintBar />
      </div>
      <div className={styles.deck}>
        <button
          aria-controls="deck-form"
          aria-expanded={listOpen}
          className={styles.toggle}
          onClick={toggleList}
          type="button"
        >
          <ListIcon />
          <span>{listOpen ? texts.hideList : texts.listLabel}</span>
        </button>
        <DeckForm isReading={isReading} />
      </div>
      <Results key={resets} />
    </div>
  );
}

/** Le deck gardé revient en général en moins d'un dixième de seconde. Au-delà de ce délai, on n'attend plus. */
const READING_LIMIT_MS = 3_000;

/** L'état de l'aide est déjà demandé quand le lien est collé. Au-delà, le navigateur bloquerait l'onglet. */
const MOXFIELD_LIMIT_MS = 1_000;

/** `isReading` : le deck gardé revient. Écrire à ce moment mélangerait les deux textes. */
function DeckForm({ isReading }: { isReading: boolean }) {
  const texts = useTexts().duplicator;
  const { text, setText, prepare, status, listOpen, reset } = useDeckStore();
  const { link, setLink, readLink, linkSite, linkError } = useDeckStore();
  const [linkProblem, setLinkProblem] = useState<"unknown" | "preview" | null>(null);
  /** Le deck ouvert sur Moxfield, dont la liste copiée est attendue. */
  const [openedDeck, setOpenedDeck] = useState<string | null>(null);
  const [copiedCount, setCopiedCount] = useState<number | null>(null);
  useEffect(() => {
    if (copiedCount === null) return;
    const timer = setTimeout(() => setCopiedCount(null), 6_000);
    return () => clearTimeout(timer);
  }, [copiedCount]);
  const { tokenSearch, addTokens } = useDeckStore();
  const hasCards = useDeckStore(({ entries }) => entries.some(({ card }) => card));
  const isChanged = useDeckStore(isListChanged);
  const [isAsking, setAsking] = useState(false);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [previousText, setPreviousText] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileLoaded, setFileLoaded] = useState(false);
  const [isDragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const listField = useRef<HTMLTextAreaElement>(null);

  const forgetFile = () => {
    setPreviousText(null);
    setFileError(null);
    setFileLoaded(false);
    setLinkProblem(null);
    setOpenedDeck(null);
  };
  const openLink = async () => {
    forgetFile();
    const deck = parseDeckLink(link);
    if (!deck) return setLinkProblem(isDeckPreview(link) ? "preview" : "unknown");
    if (deck.site === "moxfield") {
      const isLate = new Promise<false>((resolve) =>
        setTimeout(() => resolve(false), MOXFIELD_LIMIT_MS),
      );
      if (!(await Promise.race([canReadMoxfield(), isLate]))) {
        setLink(link);
        setOpenedDeck(deck.id);
        window.open(moxfieldUrl(deck.id), "_blank", "noopener,noreferrer");
        return;
      }
    }
    const before = text;
    if ((await readLink(deck)) && before.trim() !== "") setPreviousText(before);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    forgetFile();
    // Rien dans la liste : c'est le lien que la personne veut lire.
    void (text.trim() === "" && link.trim() !== "" ? openLink() : prepare(text));
  };

  // Moxfield refuse souvent : la même solution vaut pour tous ses échecs.
  const isMoxfieldRefused = linkError?.site === "moxfield" && linkError.reason !== "missing";
  const refused = isMoxfieldRefused ? parseDeckLink(link) : null;
  const toCopy = openedDeck ?? (refused?.site === "moxfield" ? refused.id : null);
  const takeList = (list: string) => {
    forgetFile();
    setLink(link);
    if (text.trim() !== "" && text !== list) setPreviousText(text);
    setCopiedCount(totalQuantity(parseDecklist(list).entries.map(({ quantity }) => quantity)));
    setText(list);
    void prepare(list);
  };

  const loadFile = async (file: File) => {
    try {
      const result = readDeckFile(new Uint8Array(await file.arrayBuffer()));
      if (!result.ok) {
        setFileError(texts.fileErrors[result.reason]);
        setFileLoaded(false);
        return;
      }
      const loaded = csvToDeckList(result.text) ?? result.text;
      setPreviousText(text.trim() === "" ? null : text);
      setText(loaded);
      setFileError(null);
      setFileLoaded(true);
    } catch {
      setFileError(texts.fileErrors.unreadable);
      setFileLoaded(false);
    }
  };

  return (
    <>
      <form className={styles.form} hidden={!listOpen} id="deck-form" onSubmit={submit}>
        <label className={styles.label} htmlFor="deck-link">
          {texts.link.field}
        </label>
        <div className={styles.linkRow}>
          <input
            aria-describedby="deck-link-hint"
            autoComplete="off"
            id="deck-link"
            inputMode="url"
            maxLength={300}
            onChange={(event) => {
              setLinkProblem(null);
              setOpenedDeck(null);
              setLink(event.target.value);
              if (parseDeckLink(event.target.value)?.site === "moxfield") void canReadMoxfield();
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void openLink();
            }}
            placeholder="https://"
            readOnly={isReading}
            spellCheck={false}
            value={link}
          />
          <button
            aria-label={texts.link.readLong}
            disabled={link.trim() === ""}
            onClick={() => void openLink()}
            type="button"
          >
            {texts.link.read}
          </button>
        </div>
        <p className={styles.hint} id="deck-link-hint">
          {texts.link.hint}
        </p>
        {linkProblem && (
          <p className={styles.error} role="alert">
            {texts.link[linkProblem]}
          </p>
        )}
        {linkSite && <LinkProgress site={linkSite} />}
        {linkError && !isMoxfieldRefused && (
          <p className={styles.error} role="alert">
            {texts.link.errors[linkError.reason](SITE_NAMES[linkError.site])}
          </p>
        )}
        {toCopy && (
          <MoxfieldCopy
            id={toCopy}
            isWaiting={openedDeck !== null}
            onList={takeList}
            onManual={() => {
              // Le texte de la liste est choisi, prêt à être remplacé.
              listField.current?.focus();
              listField.current?.select();
            }}
            onOpen={() => setOpenedDeck(toCopy)}
          />
        )}
        {copiedCount !== null && (
          <p aria-live="polite" className={styles.toast}>
            <strong>{texts.link.copied}</strong> {texts.link.copiedCount(copiedCount)}
          </p>
        )}
        <label className={styles.label} htmlFor="deck-list">
          {texts.listLabel}
        </label>
        <p className={styles.hint} id="deck-list-hint">
          {texts.listHint}
        </p>
        <textarea
          className={`${styles.list} ${isDragging ? styles.dragging : ""}`}
          id="deck-list"
          ref={listField}
          aria-describedby="deck-list-hint"
          readOnly={isReading}
          rows={10}
          spellCheck={false}
          value={text}
          onChange={(event) => setText(event.target.value)}
          // Déposer un bout de texte garde son effet habituel : seuls les fichiers sont pris ici.
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (!file) return;
            event.preventDefault();
            void loadFile(file);
          }}
        />
        {fileError && (
          <p className={styles.error} role="alert">
            {fileError}
          </p>
        )}
        {fileLoaded && !fileError && <p role="status">{texts.fileLoaded}</p>}
        {/* Un seul bouton rouge à la fois : ici tant que les cartes ne suivent pas la liste. */}
        <div className={styles.commandsRow}>
          <div className={styles.commands}>
            <button
              type="submit"
              data-variant={status === "ready" && !isChanged ? undefined : "primary"}
            >
              <ActionIcon action="prepare" />
              {texts.prepare}
            </button>
            <button onClick={() => setAsking(true)} title={texts.resetHint} type="button">
              <ActionIcon action="reset" />
              <span>{texts.reset}</span>
            </button>
          </div>
        </div>
        <div className={styles.fileRow}>
          <button
            onClick={() => fileInput.current?.click()}
            title={texts.openFileHint}
            type="button"
          >
            {texts.openFile}
          </button>
          {/* Une fois le deck affiché, ce bouton est parmi les filtres. */}
          {!hasCards && <AddButtons onOpen={setAdding} />}
          <input
            ref={fileInput}
            accept=".txt,.dec,.csv,.mtga"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void loadFile(file);
            }}
            type="file"
          />
          {status === "ready" && hasCards && !isChanged && (
            <button
              disabled={
                tokenSearch !== null && typeof tokenSearch === "object" && "value" in tokenSearch
              }
              onClick={() => void addTokens()}
              title={texts.tokens.hint}
              type="button"
            >
              {texts.tokens.add}
            </button>
          )}
          {previousText !== null && (
            <button
              onClick={() => {
                setText(previousText);
                setPreviousText(null);
                setFileLoaded(false);
              }}
              type="button"
            >
              {texts.restorePrevious}
            </button>
          )}
        </div>
        {tokenSearch === "failed" ? (
          <p className={styles.error} role="alert">
            {texts.tokens.failed}
          </p>
        ) : tokenSearch && "value" in tokenSearch ? (
          <LoadingBar
            detail={texts.tokens.reading}
            label={texts.tokens.reading}
            value={tokenSearch.value}
          />
        ) : (
          tokenSearch && <p role="status">{texts.tokens.added(tokenSearch.added)}</p>
        )}
        {isAsking && (
          <Confirm
            onCancel={() => setAsking(false)}
            onConfirm={() => {
              setAsking(false);
              forgetFile();
              reset();
            }}
            text={texts.resetPrompt}
          />
        )}
      </form>
      {/* Hors du formulaire : la fenêtre a le sien. */}
      {adding && <AddDialog onClose={() => setAdding(null)} which={adding} />}
    </>
  );
}

/** Tout ce que la liste range dans les jetons reste sous le filtre des jetons. */
const entryGroup = ({ card, line }: DeckEntry): CardGroup =>
  line.section === "tokens" ? "tokens" : cardGroup(card?.typeLine);

/** Ce qui est prêt, et la création du PDF. */
function PrintBar() {
  const exportTexts = useTexts().export;
  const texts = useTexts().duplicator;
  const { status, entries, printChoices } = useDeckStore();
  const isChanged = useDeckStore(isListChanged);
  const ready = entries.filter(({ card, line }) => card && line.quantity > 0);
  const printable = ready.filter((entry) => isPrinted(entry, printChoices));
  const count = totalQuantity(printable.map(({ line }) => line.quantity));
  const missingCount = entries
    .filter((entry) => !entry.card && isPrinted(entry, printChoices))
    .reduce((total, { line }) => total + line.quantity, 0);
  const canPrint = status === "ready" && printable.length > 0;
  const nothingToPrint = count === 0 && entries.some(({ card }) => card);

  const messages = {
    idle: texts.empty,
    loading: texts.loading,
    ready: nothingToPrint
      ? ready.length > 0
        ? texts.noGroupToPrint
        : texts.noCardsToPrint
      : entries.length > 0
        ? texts.ready(count)
        : texts.nothingToPrepare,
    error: "",
  };

  return (
    <>
      {/* Avec des cartes prêtes, le détail affiché à côté répète ce message : il reste annoncé. */}
      <p className={canPrint ? styles.srOnly : styles.status} role="status">
        {messages[status]}
      </p>
      {canPrint && (
        <ExportPanel
          entries={printedEntries(entries, printChoices)}
          isStale={isChanged}
          missingCount={missingCount}
        />
      )}
      {status === "ready" && nothingToPrint && (
        <button data-variant="primary" disabled type="button">
          <ActionIcon action="pdf" />
          {exportTexts.create}
        </button>
      )}
      {isChanged && <p className={styles.changed}>{texts.listChanged}</p>}
    </>
  );
}

/** La lecture de toutes les éditions, qui continue une fois le deck affiché. */
function EditionsSearch() {
  const texts = useTexts().duplicator;
  const search = usePrintingsStore();
  const { total, done, failed, noAide } = deckProgress(search);
  if (total === 0) return null;
  if (done < total) return <EditionsProgress />;
  const incomplete = (["scryfall", "gatherer"] as const).filter((source) => failed[source] > 0);
  return (
    <>
      {incomplete.length > 0 && (
        <p className={styles.editions} role="alert">
          {incomplete
            .map((source) => texts.editions.incomplete(failed[source], SOURCE_NAMES[source]))
            .join(" ")}{" "}
          <button onClick={() => printingsQueue.retryDeck()} type="button">
            {texts.gallery.retry}
          </button>
        </p>
      )}
      {noAide && <p className={styles.editions}>{texts.editions.noAide}</p>}
    </>
  );
}

/** Les groupes, dans l'ordre de l'écran. */
const SECTIONS = ["commander", "main", "companion", "sideboard", "maybeboard", "tokens"] as const;

function Results() {
  const texts = useTexts().duplicator;
  const {
    status,
    infoProgress,
    entries,
    problems,
    pendingFocusLine,
    clearPendingFocus,
    printChoices,
    setPrintChoice,
    removeCard,
    setCommanders,
  } = useDeckStore();
  // Le navigateur annonce la fermeture un peu après coup. Le numéro distingue une carte rouverte
  // entre-temps de celle qui se ferme : l'annonce en retard ne referme pas la nouvelle.
  const [zoomed, setZoomed] = useState<{
    card: Card;
    line: number;
    /** Les lignes d'après, à l'ouverture : un choix peut faire sortir la carte de l'écran. */
    after: number[];
    before: number[];
    id: number;
  } | null>(null);
  const zoom = (line: number, card: Card) => {
    const lines = onScreen.map((entry) => entry.line.line);
    const at = lines.indexOf(line);
    const after = lines.slice(at + 1);
    const before = lines.slice(0, Math.max(at, 0));
    setZoomed((last) => ({ card, line, after, before, id: (last?.id ?? 0) + 1 }));
  };
  const [filters, setFilters] = useState(NO_FILTERS);
  const [activeTypes, setActiveTypes] = useState<ReadonlySet<CardGroup>>(new Set());
  const found = entries.filter(({ card }) => card !== null);
  const names = new Set(found.map(({ card }) => card?.name));
  const ready = found.filter(({ line }) => line.quantity > 0);
  // Dès que le deck est prêt : le premier clic sur une carte n'attend pas.
  useEffect(() => {
    if (status === "ready") loadGallery().catch(() => {});
  }, [status]);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("list");
  const view = useViewStore((state) => state.view);
  const visibleReady = searchDeck(found, query).filter(
    (entry) => activeTypes.size === 0 || activeTypes.has(entryGroup(entry)),
  );
  const showAll = () => {
    setActiveTypes(new Set());
    setQuery("");
  };
  const counts: Partial<Record<CardGroup, number>> = {};
  for (const entry of found) {
    const group = entryGroup(entry);
    const { line } = entry;
    counts[group] = (counts[group] ?? 0) + line.quantity;
  }
  const toggleType = (group: CardGroup) =>
    setActiveTypes((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  // Une nouvelle préparation efface les filtres.
  useEffect(() => {
    if (status !== "loading") return;
    setActiveTypes(new Set());
    setQuery("");
    setOrder("list");
  }, [status]);
  const [confirming, setConfirming] = useState<{ line: number; name: string } | null>(null);
  const sections = SECTIONS.map((section) => ({
    section,
    blocks: arrange(
      visibleReady.filter(({ line }) => line.section === section),
      order,
      entryGroup,
    ).filter((block) => block.entries.length > 0),
  })).filter(({ blocks }) => blocks.length > 0);
  // « Appliquer et suivante » suit l'ordre de l'écran.
  const onScreen = sections.flatMap(({ blocks }) => blocks.flatMap((block) => block.entries));
  const next = zoomed ? onScreen.find(({ line }) => zoomed.after.includes(line.line)) : undefined;
  const previous = zoomed
    ? onScreen.findLast(({ line }) => zoomed.before.includes(line.line))
    : undefined;
  const commanders = ready
    .filter(({ line }) => line.section === "commander")
    .map(({ card }) => card?.name)
    .join(" · ");
  const missing = status === "ready" ? entries.filter(({ card }) => !card) : [];
  const fallbacks =
    status === "ready" ? entries.filter(({ card, fallback }) => card && fallback) : [];

  // À 0, la tuile garde sa place : le focus va au bouton + ; après une suppression, à la carte voisine, sinon au champ.
  useEffect(() => {
    if (pendingFocusLine === null) return;
    const target =
      pendingFocusLine === 0
        ? document.querySelector<HTMLElement>("#deck-list")
        : document.querySelector<HTMLElement>(`[data-focus-line="${pendingFocusLine}"]`);
    target?.focus();
    clearPendingFocus();
  }, [pendingFocusLine, clearPendingFocus, found]);

  return (
    <section aria-label={texts.results} className={styles.results} data-view={view}>
      {status === "error" && (
        <p className={styles.error} role="alert">
          {texts.unavailable}
        </p>
      )}
      <Problems missing={missing} problems={problems} />
      <ProblemList
        title={texts.fallbackTitle}
        items={fallbacks.map(({ line }) => ({
          line: line.line,
          text: `${line.name} (${texts.fallbackNote})`,
        }))}
      />
      {status === "loading" && <PreparationProgress />}
      {status === "ready" && <EditionsSearch />}
      {status === "loading" && entries.some(({ card }) => !card) && (
        <ul className={styles.grid} aria-hidden="true">
          {entries.flatMap(({ line, card }) =>
            card ? (
              []
            ) : (
              <li className={styles.tile} key={line.line}>
                <div className={styles.band}>{line.name}</div>
                <div className={styles.art} />
              </li>
            ),
          )}
        </ul>
      )}
      {status === "ready" && infoProgress !== null && (
        <LoadingBar detail={texts.readingInfo} label={texts.readingInfo} value={infoProgress} />
      )}
      {status === "ready" && found.length > 0 && (
        <div className={styles.commanders}>
          <Suspense fallback={null}>
            <CommanderPicker entries={entries} onChoose={setCommanders} />
          </Suspense>
        </div>
      )}
      {status === "ready" && found.length > 0 && (
        <TypeFilters
          active={activeTypes}
          counts={counts}
          isFiltered={activeTypes.size > 0 || query.trim() !== ""}
          onClear={() => setActiveTypes(new Set())}
          onToggle={toggleType}
          visibleCount={visibleReady.reduce((sum, { line }) => sum + line.quantity, 0)}
        >
          <DeckTools>
            <ArrangeBar onOrder={setOrder} onQuery={setQuery} order={order} query={query} />
          </DeckTools>
        </TypeFilters>
      )}
      {status === "ready" && visibleReady.length === 0 && found.length > 0 && (
        <p className={styles.note}>
          <span>{texts.arrange.none}</span>
          <button onClick={showAll} type="button">
            {texts.arrange.clear}
          </button>
        </p>
      )}
      {sections.map(({ section, blocks }) => {
        return (
          <div className={styles.group} key={section}>
            <SectionHeading title={texts.sections[section]}>
              {isPrintGroup(section) && (
                <Toggle
                  checked={printChoices[section]}
                  icon={printChoices[section] ? "print" : "printOff"}
                  onChange={(checked) => setPrintChoice(section, checked)}
                >
                  {texts.printAlso(texts.sections[section])}
                </Toggle>
              )}
              {section === "main" && commanders && (
                <p className={styles.commander}>{texts.commander(commanders)}</p>
              )}
            </SectionHeading>
            {blocks.map((block) => (
              <Fragment key={block.group}>
                {block.group && (
                  <h3 className={styles.typeTitle}>{texts.typeFilters.groups[block.group]}</h3>
                )}
                <ul className={styles.grid}>
                  {block.entries.map((entry) => {
                    const { line, card } = entry;
                    const runs = printRuns(entry, line.quantity);
                    // À 0 exemplaire, rien ne s'imprime, mais la carte garde son visuel.
                    const shown = runs[0]?.card ?? cardOfCopy(entry, 0);
                    if (!card || !shown) return null;
                    return (
                      <CardTile
                        card={shown}
                        key={line.line}
                        line={line.line}
                        makers={(entry.makers ?? []).filter((name) => names.has(name))}
                        onlyFace={entry.onlyFace}
                        onZoom={() => zoom(line.line, card)}
                        onRemove={() => setConfirming({ line: line.line, name: card.name })}
                        quantity={line.quantity}
                        visuals={new Set(runs.map((run) => run.card.id)).size}
                      />
                    );
                  })}
                </ul>
              </Fragment>
            ))}
          </div>
        );
      })}
      {confirming && (
        <RemoveCard
          name={confirming.name}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            removeCard(confirming.line);
          }}
        />
      )}
      {zoomed && (
        <Suspense fallback={null}>
          <PrintingGallery
            card={zoomed.card}
            filters={filters}
            key={zoomed.id}
            line={zoomed.line}
            onClose={() => setZoomed((now) => (now?.id === zoomed.id ? null : now))}
            onFilters={setFilters}
            onPrevious={
              previous?.card ? () => zoom(previous.line.line, previous.card as Card) : undefined
            }
            onNext={next?.card ? () => zoom(next.line.line, next.card as Card) : undefined}
          />
        </Suspense>
      )}
    </section>
  );
}

const ADD_DIALOGS = { official: AddOfficial, custom: AddCard } as const;
type Adding = keyof typeof ADD_DIALOGS;
/** Une carte officielle, par son nom, ou une image de la personne. */
function AddButtons({ onOpen }: { onOpen: (which: Adding) => void }) {
  const texts = useTexts().duplicator;
  return (
    <>
      <button onClick={() => onOpen("official")} type="button">
        <ActionIcon action="add" />
        {texts.addCard}
      </button>
      <button onClick={() => onOpen("custom")} title={texts.addCardHint} type="button">
        <ActionIcon action="fullArt" />
        {texts.addCustom}
      </button>
    </>
  );
}
function AddDialog({ which, onClose }: { which: Adding; onClose: () => void }) {
  const Dialog = ADD_DIALOGS[which];
  return (
    <Suspense>
      <Dialog onClose={onClose} />
    </Suspense>
  );
}
/** Une nouvelle ligne, juste sous « Visuels de tout le deck ». */
function DeckTools({ children }: { children: ReactNode }) {
  const [adding, setAdding] = useState<Adding | null>(null);
  return (
    <div className={styles.tools}>
      <DeckSet />
      {children}
      <div className={styles.add}>
        <AddButtons onOpen={setAdding} />
      </div>
      {adding && <AddDialog onClose={() => setAdding(null)} which={adding} />}
    </div>
  );
}

function Problems({ missing, problems }: { missing: DeckEntry[]; problems: DeckProblem[] }) {
  const texts = useTexts().duplicator;
  const router = useRouter();
  const create = (line: number, name: string) => {
    useWorkshopStore.setState({
      isOpen: false,
      request: { line, name, copy: null, face: 0, card: null },
    });
    void router.navigate({ to: "/incubator" });
  };
  return (
    <>
      <ProblemList
        title={texts.missingTitle}
        items={missing.map(({ line }) => {
          const reason = misreadLine(line.name);
          return {
            line: line.line,
            text: line.name,
            hint: reason ? texts.misread[reason] : undefined,
          };
        })}
        onCreate={create}
      />
      <ProblemList
        title={texts.problemsTitle}
        items={problems.map(({ line, text, reason }) => ({
          line,
          text: text.trim() ? `${text.trim()} (${texts.reasons[reason]})` : texts.reasons[reason],
        }))}
      />
    </>
  );
}

function ProblemList({
  title,
  items,
  onCreate,
}: {
  title: string;
  items: { line: number; text: string; hint?: string | undefined }[];
  /** Propose de créer soi-même ce qui n'existe nulle part. */
  onCreate?: (line: number, text: string) => void;
}) {
  const texts = useTexts().duplicator;
  if (items.length === 0) return null;
  return (
    <div className={styles.problems}>
      <h2>{title}</h2>
      <ul>
        {items.map(({ line, text, hint }, index) => (
          <li key={line}>
            {texts.line(line, hint ? `${text} (${hint})` : text)}
            {onCreate && !hint && index < MOST_NEAR && (
              <Suspense>
                <NearName line={line} name={text} />
              </Suspense>
            )}
            {onCreate && !hint && (
              <button
                aria-label={texts.createMissingNamed(text)}
                onClick={() => onCreate(line, text)}
                type="button"
              >
                {texts.createMissing}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
