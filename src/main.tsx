import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App.tsx";
import { applyTheme, readTheme } from "./app/theme.ts";
import "./app/theme.css";

applyTheme(readTheme());

const root = document.getElementById("root");
if (!root) throw new Error("Élément #root absent de index.html");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
