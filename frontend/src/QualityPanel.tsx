import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./icons";
import {
  editionCaption, entryQuality, imagesFor, isCustom, LOW_DPI, needsReview, printDpi, recommendPrinting, copyChoices, sourceLabel,
  type CardImage, type CopyChoice, type DeckEntry, type Measurements, type Printing,
} from "./deckModel";

type Scan = { running: boolean; done: number; total: number; remaining: number };
type Props = {
  entries: DeckEntry[]; measured: Measurements; editable: boolean; reviewing: boolean;
  onMeasure: (entry: DeckEntry, printing: Printing, signal: AbortSignal) => Promise<CardImage[] | null>;
  onSelections: (entry: DeckEntry, choices: CopyChoice[]) => Promise<boolean>;
  onReview: (indexes: number[] | null) => void;
  onChoose: (entry: DeckEntry, trigger: HTMLElement | null) => void;
};

// Each click measures a bounded batch, French printings first, like the desktop recommendation.
const SCAN_BUDGET = 48;
const SCAN_WORKERS = 3;

function unmeasured(entry: DeckEntry, measured: Measurements): Printing[] {
  const candidates = (entry.candidates || []).filter(card => !isCustom(card) && (card.lang === "fr" || card.lang === "en")
    && !measured[card.id] && !entry.images_by_printing?.[card.id]);
  return [...candidates.filter(card => card.lang === "fr"), ...candidates.filter(card => card.lang === "en")];
}

/** Resolution findings of the selected visuals, with the best measured variant for each card. */
export function QualityPanel({ entries, measured, editable, reviewing, onMeasure, onSelections, onReview, onChoose }: Props) {
  const [open, setOpen] = useState(false);
  const [scans, setScans] = useState<Record<number, Scan>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const controllers = useRef(new Map<number, AbortController>());
  const latest = useRef(measured); latest.current = measured;
  useEffect(() => () => { for (const controller of controllers.current.values()) controller.abort(); }, []);
  const findings = useMemo(() => entries.filter(needsReview).map(entry => {
    const quality = entryQuality(entry);
    const minimum = quality.unavailable ? 0 : quality.dpi ?? 0;
    return { entry, quality, minimum, proposal: recommendPrinting(entry, minimum, measured), remaining: unmeasured(entry, measured).length };
  }), [entries, measured]);
  const low = findings.filter(item => item.quality.low).length;
  const unavailable = findings.filter(item => item.quality.unavailable).length;
  const status = [
    low ? `${low} visuel${low > 1 ? "s" : ""} sous ${LOW_DPI} DPI` : "",
    unavailable ? `${unavailable} visuel${unavailable > 1 ? "s" : ""} indisponible${unavailable > 1 ? "s" : ""}` : "",
  ].filter(Boolean).join(" · ");

  async function scan(entry: DeckEntry, minimum: number) {
    controllers.current.get(entry.index)?.abort();
    const controller = new AbortController();
    controllers.current.set(entry.index, controller);
    const queue = unmeasured(entry, latest.current).slice(0, SCAN_BUDGET);
    const local: Measurements = { ...latest.current };
    let position = 0; let done = 0;
    const update = (running: boolean) => setScans(current => ({ ...current, [entry.index]: {
      running, done, total: queue.length, remaining: unmeasured(entry, local).length } }));
    update(true);
    const worker = async () => {
      while (position < queue.length && !controller.signal.aborted) {
        const card = queue[position++];
        const images = await onMeasure(entry, card, controller.signal).catch(() => null);
        if (controller.signal.aborted) return;
        local[card.id] = images || [];
        done++;
        update(true);
        // Stop as soon as a variant reaches the print threshold.
        const proposal = recommendPrinting(entry, minimum, local);
        if (proposal && proposal.dpi >= LOW_DPI) position = queue.length;
      }
    };
    await Promise.all(Array.from({ length: SCAN_WORKERS }, worker));
    if (!controller.signal.aborted) update(false);
    if (controllers.current.get(entry.index) === controller) controllers.current.delete(entry.index);
  }

  async function useVariant(entry: DeckEntry, card: Printing) {
    setBusy(entry.index);
    // Only the copies under the threshold or without a visual change; the others keep their choice.
    const choices = copyChoices(entry).map(copy => {
      const dpi = printDpi(imagesFor(entry, copy.printing_id), copy.face_mode);
      return dpi !== null && dpi >= LOW_DPI ? copy : { printing_id: card.id, face_mode: "both" as const };
    });
    await onSelections(entry, choices);
    setBusy(null);
  }

  if (!findings.length) return <div className="quality-bar is-ok" role="status"><Icon name="check" /> Résolution des visuels sélectionnés vérifiée.</div>;
  return <section className="quality" aria-label="Qualité d’impression">
    <div className="quality-bar">
      <p className="quality-status" role="status"><Icon name="warning" /> {status}</p>
      <div className="quality-actions">
        {!reviewing && <button type="button" className="quality-show" onClick={() => onReview(null)}>Voir les visuels à vérifier ({findings.length})</button>}
        <button type="button" className="secondary small" aria-expanded={open} aria-controls="quality-details" onClick={() => setOpen(!open)}>
          Détails de la résolution <Icon name={open ? "chevronUp" : "chevronDown"} />
        </button>
      </div>
    </div>
    {open && <div id="quality-details" className="quality-details">
      <p className="quality-hint">Une meilleure variante est proposée seulement après mesure ; elle ne remplace jamais votre choix sans action de votre part. Le français est privilégié.</p>
      <div className="quality-table-wrap"><table className="quality-table">
        <thead><tr><th scope="col">Carte ou token</th><th scope="col">Sélection actuelle</th><th scope="col">Meilleure variante mesurée</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{findings.map(({ entry, quality, minimum, proposal, remaining }) => {
          const state = scans[entry.index];
          const running = state?.running;
          return <tr key={entry.index}>
            <th scope="row">{entry.name}</th>
            <td>{quality.unavailable ? "Indisponible" : `${Math.round(quality.dpi!)} DPI`}</td>
            <td aria-live="polite">{proposal ? <>{Math.round(proposal.dpi)} DPI · {editionCaption(proposal.card)}{running ? " · mesure en cours" : ""}
              <span className="quality-variant-note">{[
                quality.unavailable ? "" : `+${Math.round(proposal.dpi - quality.dpi!)} DPI`, sourceLabel(proposal.card),
                remaining ? `comparaison partielle : ${remaining} édition${remaining > 1 ? "s" : ""} non mesurée${remaining > 1 ? "s" : ""}` : "toutes les éditions mesurées",
              ].filter(Boolean).join(" · ")}</span></>
              : running ? `Mesure des variantes en cours · ${state.done} / ${state.total}`
              : remaining ? "Variantes pas encore mesurées" : "Aucune meilleure variante mesurée"}</td>
            <td><div className="quality-row-actions">
              {!proposal && remaining > 0 && <button type="button" className="secondary small" disabled={running}
                onClick={() => void scan(entry, minimum)}>{state && !running ? "Mesurer d’autres variantes" : "Mesurer les variantes"}</button>}
              {proposal && <button type="button" className="primary small" disabled={!editable || busy === entry.index}
                onClick={() => void useVariant(entry, proposal.card)}>{busy === entry.index ? "Application…" : "Utiliser cette variante"}</button>}
              <button type="button" className="secondary small" onClick={() => onReview([entry.index])}>Voir la carte</button>
              <button type="button" className="secondary small" disabled={!editable} onClick={event => onChoose(entry, event.currentTarget)}>Choisir l’édition</button>
            </div></td>
          </tr>;
        })}</tbody>
      </table></div>
    </div>}
  </section>;
}
