/** Dessins décoratifs : le bouton qui les contient porte toujours un nom lisible. */
export function FrenchFlag() {
  return (
    <svg aria-hidden="true" height="14" viewBox="0 0 30 20" width="21">
      <path d="M0 0h30v20H0z" fill="#fff" />
      <path d="M0 0h10v20H0z" fill="#000091" />
      <path d="M20 0h10v20H20z" fill="#e1000f" />
    </svg>
  );
}

export function BritishFlag() {
  return (
    <svg aria-hidden="true" height="14" viewBox="0 0 60 40" width="21">
      <path d="M0 0h60v40H0z" fill="#012169" />
      <path d="m0 0 60 40m0-40L0 40" stroke="#fff" strokeWidth="8" />
      <path d="m0 0 60 40m0-40L0 40" stroke="#c8102e" strokeWidth="3" />
      <path d="M30 0v40M0 20h60" stroke="#fff" strokeWidth="13" />
      <path d="M30 0v40M0 20h60" stroke="#c8102e" strokeWidth="8" />
    </svg>
  );
}

export function SunIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="12" viewBox="0 0 24 24" width="12">
      <circle cx="12" cy="12" fill="currentColor" r="5" />
      <path
        d="M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1m0-15.6-2.1 2.1M6.3 17.7l-2.1 2.1"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
      />
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" height="12" viewBox="0 0 24 24" width="12">
      <path d="M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11z" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="15" viewBox="0 0 24 24" width="15">
      <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

/** Un panneau de liste à gauche des cartes. */
export function ListIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
      <path
        d="M3.5 4.5h17v15h-17zM9.5 4.5v15M5.5 8.5h2m-2 3h2"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}

export function MoreIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" height="16" viewBox="0 0 24 24" width="16">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
      <path d="m5 5 14 14M19 5 5 19" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/** Un dé. */
export function DiceIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
      <rect height="16" rx="3" stroke="currentColor" strokeWidth="1.6" width="16" x="4" y="4" />
      <path
        d="M8.5 8.5v.01M15.5 8.5v.01M12 12v.01M8.5 15.5v.01M15.5 15.5v.01"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2.4"
      />
    </svg>
  );
}

/** Deux flèches en diagonale : vers les coins pour agrandir, vers le centre pour réduire. */
export function ResizeIcon({ shrink }: { shrink: boolean }) {
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
      <path
        d={
          shrink
            ? "M20 4l-6 6m0-5v5h5M4 20l6-6m0 5v-5H5"
            : "M14 10l6-6m-5 0h5v5M10 14l-6 6m5 0H4v-5"
        }
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

/** Les actions des boutons : même trait et même taille que `ListIcon`. */
const ACTIONS = {
  /** Une carte devant une autre. */
  prepare: "M8.5 3.5h11v14h-11zM5.5 7v13.5H16M11 13.5l2-2.5 1.5 1.5 1-1 1.5 2",
  pdf: "M6 3.5h8l4.5 4.5v12.5H6zM13.5 3.5v5h5M12.2 11.5v5.5m-2.5-2.3 2.5 2.5 2.5-2.5",
  save: "M4.5 4.5h12l3 3v12h-15zM8 4.5v5h7v-5M8 19.5v-6h8v6",
  import: "M12 3.5v11m-4-4 4 4 4-4M4.5 15.5v4h15v-4",
  export: "M12 14.5v-11m-4 4 4-4 4 4M4.5 15.5v4h15v-4",
  add: "M12 5v14M5 12h14",
  open: "M3.5 18.5v-13h6l2 2.5h7v3M3.5 18.5l3-7.5h14l-3 7.5z",
  rename: "M4.5 19.5l1-4.5 10-10 3.5 3.5-10 10zM13 7.5l3.5 3.5",
  search: "M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM15 15l5 5",
  duplicate: "M8.5 8.5h11v11h-11zM15.5 5.5v-1h-11v11h1",
  /** Une flèche qui revient au départ. */
  reset: "M4.5 4.5v5h5M5 9.5a7.75 7.75 0 1 1-.6 5",
  /** Une flèche courbe vers l'arrière, puis vers l'avant. */
  undo: "M8 5 4 9l4 4M4.5 9H14a5.25 5.25 0 0 1 0 10.5H9",
  redo: "m16 5 4 4-4 4M19.5 9H10a5.25 5.25 0 0 0 0 10.5h5",
  delete: "M4.5 7h15M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10.5 10.5v5.5m3-5.5v5.5",
  /** Une imprimante, puis la même barrée. */
  print: "M7.5 9V4h9v5M7.5 16h-3V9h15v7h-3M7.5 13.5h9V20h-9z",
  printOff: "M7.5 9V4h9v5M7.5 16h-3V9h15v7h-3M7.5 13.5h9V20h-9zM3.5 3.5l17 17",
  /** Un paysage dans son cadre, un éclat, une mire. */
  fullArt: "M4.5 4.5h15v15h-15zM4.5 16l4.5-5 3.5 4 2.5-2.5 4.5 4.5M15 8.5h.01",
  foil: "M12 3.5l2 6.5 6.5 2-6.5 2-2 6.5-2-6.5-6.5-2 6.5-2z",
  highRes: "M4.5 8.5v-4h4M15.5 4.5h4v4M19.5 15.5v4h-4M8.5 19.5h-4v-4M12 9v6M9 12h6",
  /** Deux feuilles dos à dos, puis une règle. */
  duplex: "M4.5 5.5h6v13h-6zM13.5 5.5h6v13h-6zM12 3.5v17",
  ruler: "M3.5 8.5h17v7h-17zM7.5 8.5v3M12 8.5v4M16.5 8.5v3",
  /** Un œil, puis le même barré ; un cadenas fermé, puis ouvert. */
  visible: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 .01 0z",
  hidden: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 0 .01 0zM4.5 4l15 16",
  lock: "M6 10.5h12v9H6zM8.5 10.5v-3a3.5 3.5 0 0 1 7 0v3M12 14v2.5",
  unlock: "M6 10.5h12v9H6zM8.5 10.5v-3a3.5 3.5 0 0 1 6.8-1.2M12 14v2.5",
  /** Une feuille pleine devant deux autres, en coins : celle-ci seule. */
  only: "M8 8h8v8H8zM4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4",
  crown: "M4 18.5h16M4.5 15.5 3.5 7l5 4L12 5l3.5 6 5-4-1 8.5z",
  up: "M12 19V5m-5.5 5.5L12 5l5.5 5.5",
  down: "M12 5v14m-5.5-5.5L12 19l5.5-5.5",
  /** Une feuille et une flèche vers le bas : un fichier moins lourd. */
  light: "M6 3.5h8l4 4v13H6zM12 9v7M9.5 13.5l2.5 2.5 2.5-2.5",
} as const;

/** Une carte, avec une fine croix rouge en haut à droite : la suppression d'une carte entière. */
export function RemoveCardIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="24" viewBox="0 0 24 24" width="24">
      <path
        d="M12 5.75H5.5a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-7.75"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.4"
      />
      <path
        d="m15 2.75 6 6m0-6-6 6"
        stroke="var(--accent)"
        strokeLinecap="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}

export function ActionIcon({ action }: { action: keyof typeof ACTIONS }) {
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
      <path
        d={ACTIONS[action]}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
      />
    </svg>
  );
}
