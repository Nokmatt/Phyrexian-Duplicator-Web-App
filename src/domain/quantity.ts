export const MIN_QUANTITY = 0;
export const MAX_QUANTITY = 500;

/** Quantité entière de 0 à 500, ou null si la saisie est refusée. */
export function parseQuantity(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < MIN_QUANTITY || value > MAX_QUANTITY) return null;
  return value;
}

/** Quantité après un clic sur + : plafonnée à 500. */
export function increaseQuantity(quantity: number): number {
  return Math.min(MAX_QUANTITY, quantity + 1);
}

/** Quantité après un clic sur − : plancher à 0. */
export function decreaseQuantity(quantity: number): number {
  return Math.max(MIN_QUANTITY, quantity - 1);
}

/** Dernière quantité non nulle à restaurer, ou 1 si aucune n'a été vue. */
export function restoreQuantity(lastNonZero: number | undefined): number {
  return lastNonZero !== undefined && lastNonZero > 0 ? lastNonZero : 1;
}

export function totalQuantity(quantities: number[]): number {
  return quantities.reduce((total, quantity) => total + quantity, 0);
}
