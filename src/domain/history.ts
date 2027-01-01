/** Les quarante dernières actions, à annuler ou à rétablir. */
export const MAX_HISTORY = 40;
export type History<T> = {
  past: T[];
  present: T;
  future: T[];
  /** Le réglage en cours : tant qu'il dure, un glissement ou une saisie compte pour une action. */
  gesture: string | null;
};

export const startHistory = <T>(present: T): History<T> => ({
  past: [],
  present,
  future: [],
  gesture: null,
});

export function change<T>(history: History<T>, present: T, gesture: string): History<T> {
  if (history.gesture === gesture) return { ...history, present, future: [] };
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present,
    future: [],
    gesture,
  };
}

/** Le geste est fini : le suivant, même sur le même réglage, sera une autre action. */
export const settle = <T>(history: History<T>): History<T> =>
  history.gesture === null ? history : { ...history, gesture: null };

export function undo<T>({ past, present, future }: History<T>): History<T> {
  const before = past.at(-1);
  if (before === undefined) return { past, present, future, gesture: null };
  return { past: past.slice(0, -1), present: before, future: [present, ...future], gesture: null };
}

export function redo<T>({ past, present, future }: History<T>): History<T> {
  const [after, ...rest] = future;
  if (after === undefined) return { past, present, future, gesture: null };
  return { past: [...past, present], present: after, future: rest, gesture: null };
}
