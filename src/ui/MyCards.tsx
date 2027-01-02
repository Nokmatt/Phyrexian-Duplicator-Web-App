import { useState } from "react";
import { readableUrl } from "../adapters/creation-urls.ts";
import { plain } from "../domain/arrange.ts";
import { cardGroup } from "../domain/card-type.ts";
import { type Creation, type CreationType, creationUrl } from "../domain/creation.ts";
import { cardFileName } from "../domain/file-name.ts";
import { useIncubatorTexts } from "../i18n/incubator.ts";
import arrange from "./ArrangeBar.module.css";
import { downloadBlob } from "./download.ts";
import styles from "./IncubatorPage.module.css";
import { ActionIcon } from "./icons.tsx";
import own from "./MyCards.module.css";
import { RemoveCard } from "./RemoveCard.tsx";
import { SectionHeading } from "./SectionHeading.tsx";

/** En dessous, tout se voit d'un coup d'œil : chercher ne ferait que gêner. */
const SEARCH_FROM = 6;

type Props = {
  /** `null` tant qu'elles ne sont pas lues. De la plus récente à la plus ancienne. */
  creations: readonly Creation[] | null;
  unavailable: boolean;
  shownUrl: (url: string) => string | undefined;
  onAdd: (creation: Creation) => void;
  onEdit: (creation: Creation) => void;
  onRemove: (id: string) => void;
};

/** L'image telle que gardée, avec l'extension de son vrai format. */
async function readImage(url: string) {
  const blob = await (await fetch(await readableUrl(url))).blob();
  const [first] = new Uint8Array(await blob.slice(0, 1).arrayBuffer());
  if (first === undefined) throw new Error("Image vide");
  return { blob, extension: first === 0xff ? "jpg" : "png" };
}

/** Les cartes faites par la personne : les ajouter au deck, les garder en fichier, les reprendre. */
export function MyCards({ creations, unavailable, shownUrl, onAdd, onEdit, onRemove }: Props) {
  const texts = useIncubatorTexts();
  const t = texts.myCards;
  const [removing, setRemoving] = useState<Creation | null>(null);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<"date" | "name">("date");
  /** Le nom de la carte dont l'image ne se lit plus. */
  const [unreadable, setUnreadable] = useState<string | null>(null);

  const all = creations ?? [];
  const canSearch = all.length >= SEARCH_FROM;
  // Une recherche dont le champ n'est plus à l'écran ne cache rien.
  const found = canSearch
    ? all.filter(({ name }) => plain(name).includes(plain(query.trim())))
    : all;
  const shown =
    canSearch && order === "name"
      ? found.toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      : found;

  const download = async ({ id, name, faces }: Creation) => {
    setUnreadable(null);
    try {
      // Les deux faces d'abord : une image illisible n'en laisse pas une seule derrière elle.
      const images = await Promise.all(
        Array.from({ length: faces }, (_, face) => readImage(creationUrl(id, face))),
      );
      for (const [face, { blob, extension }] of images.entries())
        downloadBlob(blob, cardFileName(name, extension, face ? t.backSuffix : ""));
    } catch {
      setUnreadable(name);
    }
  };

  return (
    <>
      <SectionHeading title={texts.mine}>
        {creations && creations.length > 0 && (
          <span className={styles.hint}>{texts.count(creations.length)}</span>
        )}
      </SectionHeading>
      {canSearch && (
        <div className={arrange.bar}>
          <input
            aria-label={t.search}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.searchPlaceholder}
            type="search"
            value={query}
          />
          <select
            aria-label={t.order}
            onChange={(event) => setOrder(event.target.value === "name" ? "name" : "date")}
            value={order}
          >
            <option value="date">{t.orders.date}</option>
            <option value="name">{t.orders.name}</option>
          </select>
        </div>
      )}
      {unreadable && (
        <p className={styles.error} role="alert">
          {t.downloadFailed(unreadable)}
        </p>
      )}
      {unavailable ? (
        <p className={styles.error} role="alert">
          {texts.errors.storage}
        </p>
      ) : creations?.length === 0 ? (
        <p className={styles.hint}>{texts.empty}</p>
      ) : canSearch && shown.length === 0 ? (
        <p className={styles.hint}>{t.noneFound}</p>
      ) : (
        <ul className={styles.mine}>
          {shown.map((creation) => (
            <li key={creation.id}>
              <img
                alt=""
                data-preview
                height={680}
                src={shownUrl(creationUrl(creation.id, 0))}
                width={488}
              />
              <h3>{creation.name}</h3>
              <p className={styles.hint}>
                {texts.types[cardGroup(creation.typeLine) as CreationType]}
              </p>
              <div className={own.buttons}>
                <button
                  aria-label={texts.addNamed(creation.name)}
                  onClick={() => onAdd(creation)}
                  type="button"
                >
                  <ActionIcon action="prepare" />
                  {texts.addToDeck}
                </button>
                <button
                  aria-label={t.downloadNamed(creation.name)}
                  onClick={() => void download(creation)}
                  title={t.download}
                  type="button"
                >
                  <ActionIcon action="export" />
                </button>
                {creation.scene && (
                  <button
                    aria-label={texts.edit(creation.name)}
                    onClick={() => onEdit(creation)}
                    title={texts.edit(creation.name)}
                    type="button"
                  >
                    <ActionIcon action="rename" />
                  </button>
                )}
                <button
                  aria-haspopup="dialog"
                  aria-label={texts.remove(creation.name)}
                  onClick={() => setRemoving(creation)}
                  title={texts.remove(creation.name)}
                  type="button"
                >
                  <ActionIcon action="delete" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <RemoveCard
          name={removing.name}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            onRemove(removing.id);
            setRemoving(null);
          }}
          text={texts.removeConfirm(removing.name)}
        />
      )}
    </>
  );
}
