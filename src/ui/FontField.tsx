import { useEffect, useState } from "react";
import { CARD_FONTS, isCardFont } from "../domain/fonts.ts";
import { FONT_NAME } from "../domain/layers.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";

const OTHER = "*";

/** La police d'un texte : une des nôtres, ou une de l'ordinateur écrite par son nom. */
export function FontField({
  font,
  disabled,
  onChange,
  onFinish,
}: {
  font: string | null;
  disabled: boolean;
  onChange: (font: string | null) => void;
  onFinish: () => void;
}) {
  const t = useIncubatorTexts().layers.letters;
  const isOwn = font !== null && !isCardFont(font);
  const [isOther, setOther] = useState(isOwn);
  const [typed, setTyped] = useState(isOwn ? font : "");
  useEffect(() => {
    setOther((open) => isOwn || (open && font === null));
    if (isOwn) setTyped(font);
  }, [font, isOwn]);
  return (
    <>
      <label>
        <span>{t.font}</span>
        <select
          disabled={disabled}
          onChange={({ target: { value } }) => {
            setOther(value === OTHER);
            onChange(value === OTHER || !value ? null : value);
            onFinish();
          }}
          value={isOther ? OTHER : (font ?? "")}
        >
          <option value="">{t.firstFont}</option>
          {Object.keys(CARD_FONTS).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={OTHER}>{t.otherFont}</option>
        </select>
      </label>
      {isOther && (
        <label>
          <span>{t.fontName}</span>
          <input
            autoComplete="off"
            disabled={disabled}
            maxLength={60}
            onBlur={onFinish}
            onChange={({ target: { value } }) => {
              setTyped(value);
              const name = value.trim();
              if (FONT_NAME.test(name)) onChange(name);
            }}
            placeholder="Georgia"
            spellCheck={false}
            value={typed}
          />
        </label>
      )}
    </>
  );
}
