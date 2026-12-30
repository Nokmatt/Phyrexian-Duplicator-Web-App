import { Link, Outlet } from "@tanstack/react-router";
import { useState } from "react";
import { fr } from "../i18n/fr.ts";
import styles from "./Layout.module.css";
import { applyTheme, readTheme } from "./theme.ts";

const texts = fr.layout;

export function Layout() {
  return (
    <>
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
        </nav>
        <ThemeButton />
      </header>
      <main id="contenu" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className={styles.footer}>{texts.unofficial}</footer>
    </>
  );
}

function ThemeButton() {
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
