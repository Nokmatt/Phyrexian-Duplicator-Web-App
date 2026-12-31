import { toView, useViewStore, VIEWS } from "../app/view-store.ts";
import { ORDERS, type Order } from "../domain/arrange.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./ArrangeBar.module.css";

type Props = {
  query: string;
  order: Order;
  onQuery: (query: string) => void;
  onOrder: (order: Order) => void;
};

/** Chercher une carte par son nom, choisir l'ordre des vignettes et leur taille. */
export function ArrangeBar({ query, order, onQuery, onOrder }: Props) {
  const texts = useTexts().duplicator.arrange;
  const { view, setView } = useViewStore();
  return (
    <div className={styles.bar}>
      <input
        aria-label={texts.search}
        onChange={(event) => onQuery(event.target.value)}
        placeholder={texts.placeholder}
        type="search"
        value={query}
      />
      <select
        aria-label={texts.order}
        onChange={(event) => {
          const next = ORDERS.find((name) => name === event.target.value);
          if (next) onOrder(next);
        }}
        title={texts.order}
        value={order}
      >
        {ORDERS.map((name) => (
          <option key={name} value={name}>
            {texts.orders[name]}
          </option>
        ))}
      </select>
      <select
        aria-label={texts.view}
        onChange={(event) => setView(toView(event.target.value))}
        title={texts.view}
        value={view}
      >
        {VIEWS.map((name) => (
          <option key={name} value={name}>
            {texts.views[name]}
          </option>
        ))}
      </select>
    </div>
  );
}
