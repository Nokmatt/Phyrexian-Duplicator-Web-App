export type Theme = "dark" | "light";
const KEY = "phyrexian-foundry:theme";

/** Thème enregistré, ou sombre au premier passage. Un stockage refusé ne bloque pas le site. */
export function readTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Le choix vaut alors pour cette visite seulement.
  }
}
