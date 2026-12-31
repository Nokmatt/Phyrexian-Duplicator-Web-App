import { ORDERS, type Order } from "../domain/arrange.ts";
import { useTexts } from "../i18n/language.ts";
import styles from "./ArrangeBar.module.css";

type Props = {
  query: string;
  order: Order;
  onQuery: (query: string) => void;
  onOrder: (order: Order) => void;
};

/** Chercher une carte par son nom, et choisir l'ordre des vignettes. */
export function ArrangeBar({ query, order, onQuery, onOrder }: Props) {
  const texts = useTexts().duplicator.arrange;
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
    </div>
  );
}
