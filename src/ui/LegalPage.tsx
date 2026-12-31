import { useEffect, useState } from "react";
import { useLanguageStore, useTexts } from "../i18n/language.ts";
import type { LegalPageId, LegalTexts } from "../i18n/legal.fr.ts";
import styles from "./LegalPage.module.css";
import { LoadingBar } from "./LoadingBar.tsx";

async function loadLegal(language: "en" | "fr"): Promise<LegalTexts> {
  return language === "fr"
    ? (await import("../i18n/legal.fr.ts")).legalFr
    : (await import("../i18n/legal.en.ts")).legalEn;
}

export function LegalPage({ page }: { page: LegalPageId }) {
  const language = useLanguageStore((state) => state.language);
  const layout = useTexts().layout;
  const [texts, setTexts] = useState<LegalTexts | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setTexts(null);
    setFailed(false);
    loadLegal(language)
      .then((loaded) => {
        if (!cancelled) setTexts(loaded);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [language]);

  if (failed) {
    return <p role="alert">{layout.legalFailed}</p>;
  }
  if (!texts) {
    return (
      <>
        <p role="status">{layout.legalLoading}</p>
        <LoadingBar label={layout.legalLoading} />
      </>
    );
  }
  const content = texts.pages[page];
  return (
    <article className={styles.page}>
      <p className={styles.banner} role="note">
        {texts.banner}
      </p>
      <h1>{content.title}</h1>
      {content.sections.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ))}
    </article>
  );
}
