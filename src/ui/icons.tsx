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
