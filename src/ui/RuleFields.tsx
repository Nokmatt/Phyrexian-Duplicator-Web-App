import { type ReactNode, useState } from "react";
import { sitePath } from "../adapters/site-path.ts";
import type { CreationType } from "../domain/creation.ts";
import {
  addRow,
  asForm,
  formOf,
  formsOf,
  MANA,
  MOST_ROWS,
  type RuleForm,
  type RuleRow,
  type RuleText,
  readMana,
  readRules,
  renumbered,
  SAMPLES,
  writeMana,
  writeRules,
} from "../domain/rule-form.ts";
import type { Scene } from "../domain/scene.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import { Fold } from "./Fold.tsx";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";

type Props = {
  scene: Scene;
  type: CreationType;
  isEnglish: boolean;
  onRules: (rules: string) => void;
  onAction: (next: (scene: Scene) => Scene) => void;
  onFinish: () => void;
  /** Le texte de règles entier, écrit à la main. */
  children: ReactNode;
};

/** Le modèle de la carte, quand son type en a plusieurs : ordinaire, saga, classe, niveaux… */
export function FormChoice({
  scene,
  type,
  isEnglish,
  onAction,
}: Pick<Props, "scene" | "type" | "isEnglish" | "onAction">) {
  const t = useIncubatorTexts().ruleForm;
  const form = formOf(scene, type);
  const choices = [...new Set([...formsOf(type), form])];
  if (choices.length < 2) return null;
  return (
    <fieldset className={styles.choices}>
      <legend>{t.title}</legend>
      {choices.map((each) => (
        <label key={each}>
          <input
            checked={form === each}
            name="rule-form"
            onChange={() => onAction((side) => asForm(side, form, each, type, isEnglish))}
            type="radio"
          />
          {each === "saga" && type === "creatures" ? t.creatureSaga : t.forms[each]}
        </label>
      ))}
    </fieldset>
  );
}

/** Les textes de règles, avec les champs propres à ce type de carte. */
export function RuleFields(props: Props) {
  const { scene, type, isEnglish, onRules, onAction, onFinish, children } = props;
  const t = useIncubatorTexts().ruleForm;
  /** Ce qui s'écrit en ce moment : un champ vidé, ou une espace à la fin, ne change pas de modèle. */
  const [draft, setDraft] = useState<{ form: RuleForm; text: RuleText } | null>(null);
  const isOwn = draft !== null && writeRules(draft.form, draft.text, isEnglish) === scene.rules;
  const form = isOwn ? draft.form : formOf(scene, type);
  const text = isOwn ? draft.text : readRules(form, scene.rules);

  const write = (next: RuleText) => {
    setDraft({ form, text: next });
    onRules(writeRules(form, next, isEnglish));
  };
  /** Une action entière : ajouter, ranger ou retirer une ligne. */
  const rearrange = (rows: RuleRow[]) => {
    onFinish();
    write({ ...text, rows: renumbered(form, rows) });
    onFinish();
  };
  if (form === "land") {
    const { colors, isAny } = readMana(scene.rules);
    const setMana = (next: Parameters<typeof writeMana>[1]) =>
      onAction((side) => ({ ...side, rules: writeMana(side.rules, next, isEnglish) }));
    return (
      <>
        <fieldset className={styles.choices}>
          <legend>{t.mana}</legend>
          {MANA.map((each) => (
            <label key={each} title={t.manaNames[each]}>
              <input
                aria-label={t.manaNames[each]}
                checked={colors.includes(each)}
                onChange={({ target: { checked } }) =>
                  setMana({
                    colors: MANA.filter((one) => (one === each ? checked : colors.includes(one))),
                    isAny: false,
                  })
                }
                type="checkbox"
              />
              <img alt="" height="20" src={sitePath(`mana/${each}.svg`)} width="20" />
            </label>
          ))}
          <label>
            <input
              checked={isAny}
              onChange={({ target: { checked } }) => setMana({ colors: [], isAny: checked })}
              type="checkbox"
            />
            {t.any}
          </label>
        </fieldset>
        {children}
      </>
    );
  }
  if (form === "plain") return children;

  const change = (index: number, next: Partial<RuleRow>) =>
    write({
      ...text,
      rows: text.rows.map((each, at) => (at === index ? { ...each, ...next } : each)),
    });
  const input = (index: number, key: "head" | "name" | "kind" | "stats", label: string) => (
    <label>
      <span>{label}</span>
      <input
        autoComplete="off"
        maxLength={80}
        onBlur={onFinish}
        onChange={({ target }) => change(index, { [key]: target.value })}
        placeholder={key === "head" && form === "walker" ? t.passive : ""}
        value={text.rows[index]?.[key] ?? ""}
      />
    </label>
  );
  const words = (label: string, value: string, onChange: (value: string) => void, rows = 2) => (
    <label>
      <span>{label}</span>
      <textarea
        onBlur={onFinish}
        onChange={({ target }) => onChange(target.value)}
        rows={rows}
        value={value}
      />
    </label>
  );

  return (
    <>
      {form !== "walker" &&
        words(t.intro[form], text.intro, (intro) => write({ ...text, intro }), 3)}
      {text.rows.map((row, index) => {
        const name = t.row[form](index + 1);
        const moved = (step: 1 | -1) => {
          const rows = text.rows.toSpliced(index, 1);
          // Un niveau garde sa place : seul son texte bouge, son palier reste dans l'ordre.
          const isKept = form === "levels" || form === "class";
          const other = text.rows[index + step];
          if (!isKept || !other) return rearrange(rows.toSpliced(index + step, 0, row));
          rearrange(
            text.rows.map((each, at) =>
              at === index
                ? { ...other, head: each.head }
                : at === index + step
                  ? { ...row, head: each.head }
                  : each,
            ),
          );
        };
        return (
          <fieldset className={styles.ruleRow} key={index}>
            <legend>{name}</legend>
            {form === "adventure" && (
              <div className={styles.pair}>
                {input(index, "name", t.name)}
                {input(index, "kind", t.kind)}
              </div>
            )}
            <div className={styles.pair}>
              {input(index, "head", t.head[form])}
              {form === "levels" && input(index, "stats", t.stats)}
            </div>
            {words(t.text, row.text, (next) => change(index, { text: next }))}
            {form !== "adventure" && (
              <div className={styles.rowActions}>
                {([-1, 1] as const).map((step) => (
                  <button
                    key={step}
                    aria-label={(step < 0 ? t.up : t.down)(name)}
                    disabled={text.rows[index + step] === undefined}
                    onClick={() => moved(step)}
                    title={(step < 0 ? t.up : t.down)(name)}
                    type="button"
                  >
                    <ActionIcon action={step < 0 ? "up" : "down"} />
                  </button>
                ))}
                <button
                  aria-label={t.remove(name)}
                  disabled={text.rows.length < 2}
                  onClick={() => rearrange(text.rows.toSpliced(index, 1))}
                  title={t.remove(name)}
                  type="button"
                >
                  <ActionIcon action="delete" />
                </button>
              </div>
            )}
          </fieldset>
        );
      })}
      {form !== "adventure" && text.rows.length < MOST_ROWS && (
        <div className={styles.actions}>
          <button
            onClick={() =>
              rearrange(addRow(form, text.rows, SAMPLES[isEnglish ? "en" : "fr"].text))
            }
            type="button"
          >
            <ActionIcon action="add" />
            {t.add[form]}
          </button>
        </div>
      )}
      {form === "saga" && words(t.rest, text.rest, (rest) => write({ ...text, rest }), 1)}
      <Fold id="rules" title={t.raw}>
        {children}
      </Fold>
    </>
  );
}
