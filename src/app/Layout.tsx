import { Link, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import { useLanguageStore, useTexts } from "../i18n/language.ts";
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
          <Link to="/incubator">
            <img alt="" height={32} src="/logos/incubator.webp" width={32} />
            {texts.incubator}
          </Link>
          <Link to="/augur">
            <img alt="" height={32} src="/logos/augur.webp" width={32} />
            {texts.augur}
          </Link>
        </nav>
        <LanguageButton />
        <ThemeButton />
      </header>
      <main id="contenu" tabIndex={-1}>
        <Outlet />
      </main>
      <nav aria-label={texts.legalNav} className={styles.legalNav}>
        <Link to="/legal/conditions">{texts.legal.conditions}</Link>
        <Link to="/legal/mentions">{texts.legal.mentions}</Link>
        <Link to="/legal/confidentialite">{texts.legal.confidentialite}</Link>
        <Link to="/legal/cookies">{texts.legal.cookies}</Link>
        <Link to="/legal/propriete">{texts.legal.propriete}</Link>
        <Link to="/legal/credits">{texts.legal.credits}</Link>
        <Link to="/legal/contact">{texts.legal.contact}</Link>
      </nav>
      <footer className={styles.footer}>{texts.unofficial}</footer>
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
        className={styles.theme}
        onClick={() => {
          void setLanguage(next);
        }}
        type="button"
      >
        {texts.switchLanguage}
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
    <button className={styles.theme} onClick={change} type="button">
      {texts.useTheme[next]}
    </button>
  );
}
