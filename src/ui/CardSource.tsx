import { useEffect, useRef, useState } from "react";
import { type CardDetails, readCardDetails } from "../adapters/card-details.ts";
import { findCards } from "../adapters/scryfall.ts";
import type { Card } from "../domain/card.ts";
import type { OnlyFace } from "../domain/faces.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { ArtPicker } from "./ArtPicker.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon, BritishFlag, FrenchFlag } from "./icons.tsx";
import { LoadingBar } from "./LoadingBar.tsx";

export type CardTexts = Pick<CardDetails, "name" | "typeText" | "rules" | "flavor">;
type Props = {
  /** La carte reprise. Absente : on la cherche par le nom écrit. */
  card: Card | null;
  name: string;
  face: OnlyFace;
  onArt: (art: Blob, artist: string) => void;
  onTexts: (texts: CardTexts) => void;
  /** Ses illustrations, ou ses textes dans les deux langues. */
  kind: "arts" | "texts";
  /** La langue choisie pour le texte : elle sert aussi à la prochaine carte cherchée. */
  isEnglish?: boolean;
  onEnglish?: (isEnglish: boolean) => void;
};

/** Ce qu'une vraie carte peut donner à celle-ci : une autre illustration, ou son texte. */
export function CardSource({
  card,
  name,
  face,
  onArt,
  onTexts,
  kind,
  isEnglish = false,
  onEnglish,
}: Props) {
  const t = useIncubatorTexts().source;
  const [isBusy, setBusy] = useState(false);
  /** L'avancée de la traduction. `null` : rien à traduire. */
  const [translated, setTranslated] = useState<number | null>(null);
  const [message, setMessage] = useState<"unknown" | "network" | "onlyEnglish" | "proposed" | null>(
    null,
  );
  const [shown, setShown] = useState<Card | null>(null);
  const reading = useRef<AbortController | null>(null);
  useEffect(() => () => reading.current?.abort(), []);

  const withCard = async (use: (found: Card, signal: AbortSignal) => Promise<void> | void) => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    const { signal } = controller;
    setMessage(null);
    setBusy(true);
    setTranslated(null);
    try {
      const found =
        card ?? (await findCards([{ name: name.trim() }], { signal })).results[0]?.card ?? null;
      if (signal.aborted) return;
      if (found) await use(found, signal);
      else setMessage("unknown");
    } catch {
      if (!signal.aborted) setMessage("network");
    } finally {
      if (reading.current === controller) setBusy(false);
    }
  };
  const write = (isEnglish: boolean) => {
    onEnglish?.(isEnglish);
    // Une carte encore vide n'a rien à récrire.
    if (!card && !name.trim()) return;
    return withCard(async (found, signal) => {
      const details = await readCardDetails(found, face, {
        isEnglish,
        withoutArt: true,
        signal,
        onTranslate: setTranslated,
      });
      if (signal.aborted) return;
      if (!details) return setMessage("unknown");
      onTexts(details);
      if (details.isProposed) setMessage("proposed");
      else if (!isEnglish && !details.isFrench) setMessage("onlyEnglish");
    });
  };

  if (kind === "arts" && !card && !name.trim()) return null;
  return (
    <div className={styles.source}>
      {kind === "arts" ? (
        <button
          className={styles.artButton}
          disabled={isBusy}
          onClick={() => void withCard(setShown)}
          type="button"
        >
          <ActionIcon action="fullArt" />
          {t.arts}
        </button>
      ) : (
        <div className={styles.actions}>
          <button
            aria-pressed={!isEnglish}
            disabled={isBusy}
            onClick={() => void write(false)}
            title={t.frenchHint}
            type="button"
          >
            <FrenchFlag />
            {t.french}
          </button>
          <button
            aria-pressed={isEnglish}
            disabled={isBusy}
            onClick={() => void write(true)}
            title={t.englishHint}
            type="button"
          >
            <BritishFlag />
            {t.english}
          </button>
        </div>
      )}
      {isBusy && (
        <LoadingBar
          detail={t[translated === null ? "reading" : "translating"]}
          label={t.reading}
          value={translated || undefined}
        />
      )}
      {message && (
        <p className={styles.hint} role="status">
          {t[message]}
        </p>
      )}
      {shown && (
        <ArtPicker
          face={face}
          name={shown.name.split(" // ")[face] ?? shown.name}
          oracleId={shown.oracleId}
          onChoose={onArt}
          onClose={() => setShown(null)}
        />
      )}
    </div>
  );
}
