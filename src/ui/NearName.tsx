import { useEffect, useState } from "react";
import { type NamedCard, searchCards } from "../adapters/card-search.ts";
import { useDeckStore } from "../app/deck-store.ts";
import { closestNames } from "../domain/closest-name.ts";
import { useTexts } from "../i18n/language.ts";
import { LoadingBar } from "./LoadingBar.tsx";

/** Les cartes dont le nom ressemble à celui d'une ligne introuvable. Un clic corrige la ligne. */
export default function NearName({ line, name }: { line: number; name: string }) {
  const texts = useTexts().duplicator;
  const [found, setFound] = useState<NamedCard[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    searchCards(name, { isDeep: true, signal }).then(
      (cards) => {
        if (signal.aborted) return;
        // La meilleure, et une autre seulement si elle se ressemble vraiment.
        const near = closestNames(
          name,
          cards.map((each) => each.name),
          2,
        );
        const isShown = (each: NamedCard, index: number) => index === 0 || near.includes(each.name);
        setFound(cards.filter(isShown).slice(0, 2));
      },
      // Sans réseau, la ligne reste comme elle est.
      () => !signal.aborted && setFound([]),
    );
    return () => controller.abort();
  }, [name]);
  const take = (chosen: string) => {
    const { text, setText, prepare } = useDeckStore.getState();
    const rows = text.split("\n");
    const row = rows[line - 1];
    // La liste a changé depuis : rien à corriger.
    if (!row?.includes(name)) return;
    rows[line - 1] = row.replace(name, () => chosen);
    const fixed = rows.join("\n");
    setText(fixed);
    void prepare(fixed);
  };
  if (!found) return <LoadingBar detail={name} label={texts.loading} />;
  return found.map(({ card, name: near }) => (
    <button key={card.id} onClick={() => take(near)} type="button">
      {texts.takeNear(near)}
    </button>
  ));
}
