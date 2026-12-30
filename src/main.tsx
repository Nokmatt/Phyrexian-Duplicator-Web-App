import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App.tsx";
import { applyTheme, readTheme } from "./app/theme.ts";
import { initializeLanguage } from "./i18n/language.ts";
import "./app/theme.css";

applyTheme(readTheme());

async function start() {
  const root = document.getElementById("root");
  if (!root) throw new Error("Élément #root absent de index.html");
  if ((await initializeLanguage()) === null) {
    // Aucune langue n'a pu être chargée : une phrase bilingue vaut mieux qu'une page vide.
    createRoot(root).render(
      <main>
        <p lang="en">The language could not be loaded. Please reload the page.</p>
        <p lang="fr">La langue n'a pas pu être chargée. Recharge la page.</p>
      </main>,
    );
    return;
  }
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
