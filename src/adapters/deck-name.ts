import { commanderName, suggestedDeckNameFromText } from "../domain/project.ts";

const KEY = "phyrexian-foundry-deck-name";

/** `leader` : le commandant écrit dans la liste. Une autre liste ne reprend pas ce nom. */
function readKept(): { leader: string; name: string } | null {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!kept || typeof kept !== "object" || !("leader" in kept && "name" in kept)) return null;
    const { leader, name } = kept;
    return typeof leader === "string" && typeof name === "string" ? { leader, name } : null;
  } catch {
    return null;
  }
}

function keep(leader: string, name: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ leader, name: name.trim() }));
  } catch {
    // Sans ce souvenir, le nom proposé est celui du commandant.
  }
}

/** Le deck ouvert ou enregistré sous ce nom le garde, même modifié ensuite. */
export const rememberName = (text: string, name: string) =>
  keep(suggestedDeckNameFromText(text), name);

/** Le deck en cours suit son nom quand il change dans Vault. */
export function followRename(before: string, after: string): void {
  const kept = readKept();
  if (kept?.name === before) keep(kept.leader, after);
}

/** Le nom à proposer pour le deck en cours. */
export function proposedName(text: string, entries: Parameters<typeof commanderName>[1]): string {
  const kept = readKept();
  const leader = suggestedDeckNameFromText(text);
  return leader && kept?.leader === leader ? kept.name : commanderName(text, entries);
}
