import { Link } from "@tanstack/react-router";
import { sitePath } from "../adapters/site-path.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./Footer.module.css";

export function Footer() {
  const texts = useTexts().layout;
  return (
    <div className={styles.bottom}>
      <img alt="" className={styles.logo} src={sitePath("logos/foundry.webp")} />
      <nav aria-label={texts.legalNav} className={styles.links}>
        <Link to="/legal/conditions">{texts.legal.conditions}</Link>
        <Link to="/legal/mentions">{texts.legal.mentions}</Link>
        <Link to="/legal/confidentialite">{texts.legal.confidentialite}</Link>
        <Link to="/legal/cookies">{texts.legal.cookies}</Link>
        <Link to="/legal/propriete">{texts.legal.propriete}</Link>
        <Link to="/legal/credits">{texts.legal.credits}</Link>
        <Link to="/legal/contact">{texts.legal.contact}</Link>
      </nav>
      <footer>{texts.unofficial}</footer>
    </div>
  );
}
