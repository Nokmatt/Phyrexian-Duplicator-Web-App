import { useEffect, useRef, useState } from "react";
import { looksLikeDeck } from "../domain/deck-link.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./DuplicatorPage.module.css";

export const moxfieldUrl = (id: string) => `https://moxfield.com/decks/${id}`;

/** La dernière liste posée d'elle-même : la retrouver au retour veut dire que rien n'a été copié. */
let lastPasted = "";

type Props = {
  id: string;
  /** L'onglet de Moxfield est ouvert : au retour, la liste copiée se pose toute seule. */
  isWaiting: boolean;
  onOpen: () => void;
  onList: (text: string) => void;
  /** Le presse-papiers ne se lit pas : la personne colle elle-même dans la liste. */
  onManual: () => void;
};

/** Moxfield ne se lit pas d'ici : la personne copie sa liste là-bas, et le site fait le reste. */
export function MoxfieldCopy({ id, isWaiting, onOpen, onList, onManual }: Props) {
  const texts = useTexts().duplicator.link;
  const [problem, setProblem] = useState<"denied" | "notDeck" | null>(null);
  const isReading = useRef(false);

  const paste = async (isAuto: boolean) => {
    // Chrome demande l'accord de la personne : la fenêtre revient alors une deuxième fois.
    if (isReading.current) return;
    isReading.current = true;
    const text = await navigator.clipboard?.readText().catch(() => undefined);
    isReading.current = false;
    if (text !== undefined && looksLikeDeck(text) && !(isAuto && text === lastPasted)) {
      lastPasted = text;
      setProblem(null);
      return onList(text);
    }
    setProblem(text === undefined ? "denied" : "notDeck");
    if (!isAuto) onManual();
  };

  const onReturn = useRef(paste);
  onReturn.current = paste;
  useEffect(() => {
    if (!isWaiting) return;
    const back = () => {
      if (document.visibilityState === "visible") void onReturn.current(true);
    };
    window.addEventListener("focus", back);
    return () => window.removeEventListener("focus", back);
  }, [isWaiting]);

  return (
    <>
      <p className={styles.changed} role="alert">
        {texts.moxfield}
      </p>
      {problem && (
        <p className={styles.error} role="alert">
          {texts.pasteProblems[problem]}
        </p>
      )}
      <div className={styles.fileRow}>
        <a href={moxfieldUrl(id)} onClick={onOpen} rel="noreferrer" target="_blank">
          {texts.openMoxfield}
        </a>
        <button onClick={() => void paste(false)} type="button">
          {texts.paste}
        </button>
      </div>
    </>
  );
}
