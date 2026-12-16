import { useState } from "react";
import symbols from "./mana-symbols.json";
import "./mana-cost.css";

type SymbolInfo = { file: string; label: string };
const catalog: Record<string, SymbolInfo> = symbols;
const colors: Record<string, string> = { W: "blanc", U: "bleu", B: "noir", R: "rouge", G: "vert", C: "incolore", S: "neigeux", P: "phyrexian" };

/** The original spelling remains available for unusual or future symbols. */
function description(symbol: string): string {
  const inner = symbol.slice(1, -1);
  const parts = inner.split("/");
  if (parts.every(part => colors[part] || /^\d+$/.test(part)))
    return parts.map(part => colors[part] || `${part} mana générique`).join(" ou ");
  if (/^\d+$/.test(inner)) return `${inner} mana générique`;
  if (["X", "Y", "Z"].includes(inner)) return `${inner} mana générique`;
  return symbol;
}

function ManaSymbol({ symbol }: {symbol: string}) {
  const [unavailable, setUnavailable] = useState(false);
  const info = catalog[symbol];
  if (!info || unavailable) return <span aria-hidden="true" className="mana-fallback">{symbol}</span>;
  return <img className="mana-symbol" src={`${import.meta.env.BASE_URL}mana-scryfall/${info.file}`} alt="" aria-hidden="true" draggable={false} onError={() => setUnavailable(true)} />;
}

/** Screen-only mana icons; selected card files and print assets remain untouched. */
export function ManaCost({ cost }: {cost: string}) {
  const parts = cost.split(/(\{[^{}]+\})/g).filter(Boolean);
  return <span className="mana-cost" aria-label={`Coût en mana : ${parts.map(part => part.startsWith("{") && part.endsWith("}") ? description(part) : part).join(", ")}`}>
    {parts.map((part, index) => part.startsWith("{") && part.endsWith("}")
      ? <ManaSymbol key={`${index}:${part}`} symbol={part} />
      : <span aria-hidden="true" key={`${index}:${part}`}>{part}</span>)}
  </span>;
}
