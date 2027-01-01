/** Le navigateur lit l'adresse après le clic : la libérer aussitôt couperait le téléchargement. */
const RELEASE_DELAY_MS = 10_000;

/** Enregistre un fichier chez la personne. */
export function downloadFile(content: string, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), RELEASE_DELAY_MS);
}
