import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { proposedName, rememberName } from "../adapters/deck-name.ts";
import { projectStore } from "../adapters/project-store.ts";
import { snapshotFromState, useDeckStore } from "../app/deck-store.ts";
import type { LibraryError } from "../i18n/fr.ts";
import { useTexts } from "../i18n/language.ts";
import { Confirm } from "./Confirm.tsx";
import { NameForm } from "./NameForm.tsx";

/** Enregistre le deck en cours dans Vault, sans quitter Duplicator. */
export function SaveDeck({ onClose }: { onClose: () => void }) {
  const texts = useTexts().library;
  const [name, setName] = useState(() => {
    const { text, entries } = useDeckStore.getState();
    return proposedName(text, entries);
  });
  const [state, setState] = useState<"asking" | "duplicate" | "saved" | LibraryError>("asking");

  const save = async (overwrite: boolean) => {
    const snapshot = snapshotFromState(useDeckStore.getState());
    const result = await projectStore.saveNamed(name, snapshot, { overwrite });
    if (result.ok) rememberName(snapshot.text, name);
    setState(result.ok ? "saved" : result.reason);
  };

  if (state === "saved")
    return (
      <p role="status">
        {texts.saved}{" "}
        <Link onClick={onClose} to="/library">
          {texts.title}
        </Link>
      </p>
    );
  if (state === "duplicate")
    return (
      <Confirm
        onCancel={() => setState("asking")}
        onConfirm={() => void save(true)}
        text={texts.duplicatePrompt(name.trim())}
      />
    );
  return (
    <>
      <NameForm
        label={texts.nameLabel}
        name={name}
        onCancel={onClose}
        onChange={setName}
        onSubmit={() => void save(false)}
        submitLabel={texts.save}
      />
      {state !== "asking" && <p role="alert">{texts.errors[state]}</p>}
    </>
  );
}
