import type { FormEvent, ReactNode } from "react";
import { MAX_DECK_NAME_LENGTH } from "../domain/project.ts";
import { useTexts } from "../i18n/language.ts";
import { closeOnEscape, useBorrowedFocus } from "./Confirm.tsx";
import styles from "./LibraryPage.module.css";

type Props = {
  children?: ReactNode;
  label: string;
  name: string;
  submitLabel: string;
  onChange: (name: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
};
/** Le nom à donner à un deck. */
export function NameForm({
  children,
  label,
  name,
  submitLabel,
  onChange,
  onSubmit,
  onCancel,
}: Props) {
  const texts = useTexts().library;
  const input = useBorrowedFocus<HTMLInputElement>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form className={styles.sheet} onKeyDown={closeOnEscape(onCancel)} onSubmit={submit}>
      {children}
      <label htmlFor="deck-name">{label}</label>
      <input
        autoComplete="off"
        id="deck-name"
        maxLength={MAX_DECK_NAME_LENGTH}
        onChange={(event) => onChange(event.target.value)}
        ref={input}
        value={name}
      />
      <button onClick={onCancel} type="button">
        {texts.cancel}
      </button>
      <button data-variant="primary" type="submit">
        {submitLabel}
      </button>
    </form>
  );
}
