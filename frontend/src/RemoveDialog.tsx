import { useId, useLayoutEffect, useRef, useState } from "react";
import type { DeckEntry } from "./deckModel";

type Props = { entry: DeckEntry; initialCount?: number; busy?: boolean; error?: string; onCancel: () => void; onConfirm: (removed: number) => void };

/** Desktop « Retirer de l’impression… » : one copy asks yes or no, several ask how many. */
export function RemoveDialog({ entry, initialCount = 1, busy = false, error = "", onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const quantity = entry.quantity;
  const [count, setCount] = useState(String(Math.max(1, Math.min(initialCount, quantity))));
  const titleId = useId(); const hintId = useId();
  const parsed = Number(count);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= quantity;
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    // The number when several copies can go, else the confirmation: a removal can be undone.
    const first = modal?.querySelector<HTMLInputElement | HTMLButtonElement>("[data-autofocus]");
    first?.focus();
    if (first instanceof HTMLInputElement) first.select();
    return () => { if (modal?.open) modal.close(); };
  }, []);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (quantity <= 1) onConfirm(quantity);
    else if (valid) onConfirm(parsed);
  }
  return <dialog ref={dialog} className="remove-dialog" aria-labelledby={titleId} aria-describedby={hintId}
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <form onSubmit={submit}>
      <h2 id={titleId}>{quantity > 1 ? "Retirer des exemplaires" : "Retirer de l’impression"}</h2>
      {quantity > 1 ? <>
        <label htmlFor={`${titleId}-count`}>Combien d’exemplaires de « {entry.name} » retirer (1 à {quantity}) ?</label>
        <div className="remove-count">
          <input id={`${titleId}-count`} type="number" inputMode="numeric" min={1} max={quantity} value={count}
            onChange={event => setCount(event.target.value)} data-autofocus aria-invalid={!valid} />
          <button type="button" className="secondary" onClick={() => setCount(String(quantity))}>Tous ({quantity})</button>
        </div>
        {!valid && <p className="error" role="alert">Indique un nombre entre 1 et {quantity}.</p>}
      </> : <p>Retirer « {entry.name} » de l’impression ?</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <p id={hintId} className="remove-hint">{quantity > 1 ? "Les derniers exemplaires sont retirés en premier. " : ""}Une carte retirée reste disponible dans « Cartes retirées de l’impression ».</p>
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Annuler</button>
        <button type="submit" className="danger" disabled={busy || (quantity > 1 && !valid)} data-autofocus={quantity <= 1 || undefined}>
          {busy ? "Retrait…" : quantity > 1 && valid && parsed < quantity ? `Retirer ${parsed} exemplaire${parsed > 1 ? "s" : ""}` : "Retirer de l’impression"}
        </button>
      </div>
    </form>
  </dialog>;
}
