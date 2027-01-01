/**
 * Demande au navigateur de ne jamais effacer les decks et les cartes pour gagner de la place.
 * Après un enregistrement voulu, et non à l'ouverture : certains navigateurs posent la question.
 */
export function keepStorage(): void {
  if (typeof navigator === "undefined") return;
  // Un refus ne change rien : l'enregistrement a déjà eu lieu.
  navigator.storage?.persist?.().catch(() => {});
}
