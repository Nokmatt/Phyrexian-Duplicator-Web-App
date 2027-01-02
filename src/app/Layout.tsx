import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { sitePath } from "../adapters/site-path.ts";
import type { Texts } from "../i18n/fr.ts";
import { useLanguageStore, useTexts } from "../i18n/language.ts";
import { BritishFlag, FrenchFlag, MoonIcon, SunIcon } from "../ui/icons.tsx";
import { WorkStatus } from "../ui/WorkStatus.tsx";
import { Footer } from "./Footer.tsx";
import styles from "./Layout.module.css";
import { applyTheme, readTheme } from "./theme.ts";

/** À part, et jamais au doigt : il n'y a pas de survol. */
const HoverPreview = lazy(() => import("../ui/HoverPreview.tsx"));
const canHover = () => matchMedia("(any-hover: hover)").matches;

/** Une seule fonction : le titre de l'onglet suit la page et la langue. */
export function documentTitleForPath(pathname: string, texts: Texts): string {
  const { layout } = texts;
  const labels = new Map([
    ["/", layout.duplicator],
    ["/library", layout.library],
    ["/incubator", layout.incubator],
    ["/augur", layout.augur],
    ...Object.entries(layout.legal).map(([id, label]) => [`/legal/${id}`, label] as const),
  ]);
  // « /library/ » ouvre la même page que « /library ».
  const label = labels.get(pathname.replace(/(.)\/+$/, "$1")) ?? layout.notFound;
  return `${label} · ${layout.brand}`;
}

export function Layout() {
  const texts = useTexts();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    document.title = documentTitleForPath(pathname, texts);
  }, [pathname, texts]);
  const layout = texts.layout;
  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#contenu">
        {layout.skip}
      </a>
      <header className={styles.header}>
        <Link className={styles.brand} to="/">
          <img alt="" height={38} src={sitePath("logos/foundry.webp")} width={38} />
          <span>{layout.brand}</span>
        </Link>
        <nav aria-label={layout.navigation} className={styles.nav}>
          <Link to="/">
            <img alt="" height={26} src={sitePath("logos/duplicator.webp")} width={26} />
            {layout.duplicator}
          </Link>
          <Link to="/library">
            <img alt="" height={26} src={sitePath("logos/decks.webp")} width={26} />
            {layout.library}
          </Link>
          <Link to="/incubator">
            <img alt="" height={26} src={sitePath("logos/incubator.webp")} width={26} />
            {layout.incubator}
          </Link>
          <Link to="/augur">
            <img alt="" height={26} src={sitePath("logos/augur.webp")} width={26} />
            {layout.augur}
          </Link>
        </nav>
        <div className={styles.settings}>
          <LanguageButton />
          <ThemeButton />
        </div>
      </header>
      <main id="contenu" tabIndex={-1}>
        {pathname !== "/" && <WorkStatus />}
        <Outlet />
      </main>
      <Footer />
      {canHover() && (
        <Suspense fallback={null}>
          <HoverPreview />
        </Suspense>
      )}
    </div>
  );
}

/** Panne d'une page : le rechargement redemande aussi le fichier qui a manqué. */
export function PageError() {
  const texts = useTexts().layout;
  return (
    <>
      <h1>{texts.errorTitle}</h1>
      <p>{texts.errorMessage}</p>
      <button data-variant="primary" onClick={() => window.location.reload()} type="button">
        {texts.retry}
      </button>
    </>
  );
}

function LanguageButton() {
  const texts = useTexts().layout;
  const language = useLanguageStore((state) => state.language);
  const loadError = useLanguageStore((state) => state.loadError);
  const setLanguage = useLanguageStore((state) => state.setLanguage);
  return (
    <>
      <button
        className={styles.flag}
        aria-label={texts.languageMenu}
        title={texts.languageMenu}
        popoverTarget="languages"
        type="button"
      >
        <svg
          aria-hidden="true"
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <circle cx="12" cy="12" r="10" />
          <ellipse cx="12" cy="12" rx="4" ry="10" />
          <path d="M2 12h20" />
        </svg>
      </button>
      <div popover="auto" id="languages" className={styles.languages}>
        {(["fr", "en"] as const).map((code) => (
          <button
            type="button"
            lang={code}
            key={code}
            aria-pressed={language === code}
            onClick={(event) => {
              event.currentTarget.parentElement?.hidePopover();
              void setLanguage(code);
            }}
          >
            {code === "fr" ? <FrenchFlag /> : <BritishFlag />}
            {code === "fr" ? "Français" : "English"}
          </button>
        ))}
      </div>
      {loadError && <p role="alert">{texts.languageFailed}</p>}
    </>
  );
}

function ThemeButton() {
  const texts = useTexts().layout;
  const [theme, setTheme] = useState(readTheme);
  const next = theme === "dark" ? "light" : "dark";
  const change = () => {
    applyTheme(next);
    setTheme(next);
  };
  return (
    <button
      aria-label={texts.useTheme[next]}
      className={styles.switch}
      data-theme-shown={theme}
      onClick={change}
      title={texts.useTheme[next]}
      type="button"
    >
      <SunIcon />
      <MoonIcon />
    </button>
  );
}
