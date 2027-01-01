import type { SearchStep } from "../adapters/scryfall.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { openInTab, usePdfStore } from "../app/pdf-store.ts";
import { deckProgress } from "../app/printings-queue.ts";
import { usePrintingsStore } from "../app/printings-store.ts";
import { isAideRemote } from "../domain/aide-path.ts";
import type { DeckLink } from "../domain/deck-link.ts";
import type { Texts } from "../i18n/fr.ts";
import { useTexts } from "../i18n/language.ts";
import { LoadingBar } from "./LoadingBar.tsx";
import { PdfProgress } from "./PdfProgress.tsx";
import { describeSearch } from "./search-text.ts";
import styles from "./WorkStatus.module.css";

function describeStep(step: SearchStep, texts: Texts["duplicator"]["searchSteps"]): string {
  if (step.kind === "pause") return texts.pause(step.seconds);
  const { from, to, total, names, page } = step;
  return [
    texts[step.kind],
    texts.position(from, to, total),
    ...(page ? [texts.page(page.number, page.total)] : []),
    names.join(", "),
  ].join(" · ");
}

export const SITE_NAMES = { archidekt: "Archidekt", moxfield: "Moxfield", edhrec: "EDHREC" };

/** La lecture d'un deck par son lien. */
export function LinkProgress({ site }: { site: DeckLink["site"] }) {
  const texts = useTexts().duplicator.link;
  return (
    <LoadingBar
      detail={(isAideRemote && site !== "edhrec" ? texts.waking : texts.reading)(SITE_NAMES[site])}
      label={texts.label}
    />
  );
}

/** La recherche des cartes de la liste. */
export function PreparationProgress() {
  const texts = useTexts().duplicator;
  const { searchStep, searchProgress, searchSince } = useDeckStore();
  return (
    <LoadingBar
      detail={searchStep ? describeStep(searchStep, texts.searchSteps) : texts.loading}
      label={texts.loading}
      since={searchSince}
      value={searchProgress}
    />
  );
}

/** La lecture de toutes les éditions, tant qu'il reste une carte à lire. */
export function EditionsProgress() {
  const texts = useTexts().duplicator;
  const search = usePrintingsStore();
  const { total, done, value, current } = deckProgress(search);
  if (done >= total) return null;
  return (
    <LoadingBar
      detail={[
        texts.editions.title,
        texts.searchSteps.position(done + 1, done + 1, total),
        ...(current ? [describeSearch(current, texts)] : []),
      ].join(" · ")}
      label={texts.editions.label}
      since={search.since}
      value={value}
    />
  );
}

/** Dans les autres onglets : ce qui continue dans Duplicator, et le PDF quand il est prêt. */
export function WorkStatus() {
  const texts = useTexts().export;
  const status = useDeckStore((state) => state.status);
  const linkSite = useDeckStore((state) => state.linkSite);
  const { job, stop } = usePdfStore();
  const message =
    job.state === "done"
      ? texts.done
      : job.state === "changed"
        ? texts.changed
        : job.state === "failed"
          ? job.cardName
            ? texts.failedCard(job.cardName)
            : texts.failed
          : job.state === "failedHelper"
            ? texts.failedHelper
            : "";
  return (
    <div className={styles.work}>
      {linkSite && <LinkProgress site={linkSite} />}
      {status === "loading" && <PreparationProgress />}
      {status === "ready" && <EditionsProgress />}
      {job.state === "running" && (
        <div className={styles.row}>
          <PdfProgress job={job} />
          <button onClick={stop} type="button">
            {texts.stop}
          </button>
        </div>
      )}
      <div className={styles.row}>
        <span role="status">{message}</span>
        {job.state === "done" && job.tab !== "none" && (
          <button onClick={() => openInTab(job.url)} type="button">
            {texts.open}
          </button>
        )}
      </div>
    </div>
  );
}
