import { CREATION_TYPES, type CreationType } from "../domain/creation.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";

type Props = { type: CreationType; onChange: (type: CreationType) => void };

/** Le type qui range la carte dans les filtres du deck. */
export function TypeSelect({ type, onChange }: Props) {
  const texts = useIncubatorTexts();
  return (
    <label>
      <span>{texts.type}</span>
      <select onChange={(event) => onChange(event.target.value as CreationType)} value={type}>
        {(Object.keys(CREATION_TYPES) as CreationType[]).map((each) => (
          <option key={each} value={each}>
            {texts.types[each]}
          </option>
        ))}
      </select>
    </label>
  );
}
