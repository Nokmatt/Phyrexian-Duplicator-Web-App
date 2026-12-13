import React from "react";
import { createRoot } from "react-dom/client";

function App() {
  return <main><h1>Phyrexian Duplicator</h1><p>Socle de développement. La préparation des decks arrive dans les prochaines étapes.</p></main>;
}

const root = document.getElementById("root");
if (!root) throw new Error("Élément racine introuvable");
createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
