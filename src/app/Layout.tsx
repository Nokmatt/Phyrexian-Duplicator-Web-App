import { Link, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import { useLanguageStore, useTexts } from "../i18n/language.ts";
import { BritishFlag, FrenchFlag, MoonIcon, SunIcon } from "../ui/icons.tsx";
import { Footer } from "./Footer.tsx";
import styles from "./Layout.module.css";
import { applyTheme, readTheme } from "./theme.ts";

export function Layout() {
  const texts = useTexts().layout;
  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#contenu">
        {texts.skip}
      </a>
      <header className={styles.header}>
        <Link className={styles.brand} to="/">
          <img alt="" height={48} src="/logos/foundry.webp" width={48} />
          <span>{texts.brand}</span>
        </Link>
        <nav aria-label={texts.navigation} className={styles.nav}>
          <Link to="/">
            <img alt="" height={32} src="/logos/duplicator.webp" width={32} />
            {texts.duplicator}
          </Link>
          <Link to="/library">{texts.library}</Link>
          <Link to="/incubator">
            <img alt="" height={32} src="/logos/incubator.webp" width={32} />
            {texts.incubator}
          </Link>
          <Link to="/augur">
            <img alt="" height={32} src="/logos/augur.webp" width={32} />
            {texts.augur}
          </Link>
        </nav>
        <div className={styles.settings}>
          <LanguageButton />
          <ThemeButton />
        </div>
      </header>
      <main id="contenu" tabIndex={-1}>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

function LanguageButton() {
  const texts = useTexts().layout;
  const language = useLanguageStore((state) => state.language);
  const loadError = useLanguageStore((state) => state.loadError);
  const setLanguage = useLanguageStore((state) => state.setLanguage);
  const next = language === "fr" ? "en" : "fr";
  return (
    <>
      <button
        aria-label={texts.switchLanguage}
        className={styles.flag}
        title={texts.switchLanguage}
        onClick={() => {
          void setLanguage(next);
        }}
        type="button"
      >
        {next === "en" ? <BritishFlag /> : <FrenchFlag />}
      </button>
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
