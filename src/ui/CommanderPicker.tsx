import { useState } from "react";
import { canLead, commanderChoices } from "../domain/commander.ts";
import { fold } from "../domain/printing.ts";
import type { SavedEntry } from "../domain/project.ts";
import { useTexts } from "../i18n/language.ts";
import { SetPicker } from "./SetPicker.tsx";

type Props = {
  entries: readonly SavedEntry[];
  /** Les numéros de ligne des commandants : aucun, un, ou deux partenaires. */
  onChoose: (lines: number[]) => void;
};

/** Le commandant, choisi parmi les cartes du deck, avec une recherche dans la liste. */
export function CommanderPicker({ entries, onChoose }: Props) {
  const texts = useTexts().commander;
  const [isAdding, setAdding] = useState(false);
  const choices = commanderChoices(entries);
  const chosen = entries
    .filter(({ line }) => line.section === "commander")
    .map(({ line }) => line.line);
  const options = choices.map((entry) => ({
    code: String(entry.line.line),
    name: entry.card?.name ?? entry.line.name,
    // Le nom écrit dans la liste et celui de la carte peuvent être en deux langues.
    numbers: [entry.line.name, ...(entry.card?.faces ?? []).map(({ name }) => name)],
    canLead: canLead(entry),
  }));
  const find = (_: unknown, query: string) => {
    const wanted = fold(query);
    return options.filter(({ name, numbers }) =>
      [name, ...numbers].some((each) => fold(each).includes(wanted)),
    );
  };
  const detail = (code: string) => {
    const option = options.find((each) => each.code === code);
    const other = option?.numbers.find((name) => name !== option.name);
    return [option?.canLead && texts.canLead, other].filter(Boolean).join(" · ");
  };
  const picker = (index: 0 | 1) => {
    const value = chosen[index];
    return (
      <SetPicker
        all={texts.none}
        detail={detail}
        find={find}
        hasClear={false}
        label={index === 0 ? texts.label : texts.partner}
        onChoose={(code) => {
          const others = chosen.filter((line, at) => at !== index && String(line) !== code);
          const line = code === "" ? [] : [Number(code)];
          setAdding(false);
          onChoose(index === 0 ? [...line, ...others] : [...others, ...line]);
        }}
        {...(value === undefined ? { placeholder: texts.choose } : {})}
        sets={options}
        texts={{ setSearch: texts.search, setNone: texts.notFound }}
        value={value === undefined ? "" : String(value)}
      />
    );
  };
  return (
    <>
      {picker(0)}
      {chosen.length > 1 || (isAdding && chosen.length === 1)
        ? picker(1)
        : chosen.length === 1 && (
            <button
              aria-label={texts.addPartner}
              onClick={() => setAdding(true)}
              title={texts.addPartner}
              type="button"
            >
              +
            </button>
          )}
    </>
  );
}
