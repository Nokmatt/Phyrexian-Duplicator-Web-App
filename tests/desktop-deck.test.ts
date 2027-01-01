import { describe, expect, it } from "vitest";
import { isDesktopDeck, readDesktopDeck } from "../src/adapters/desktop-deck.ts";
import { parseExportText } from "../src/adapters/project-store.ts";
import { matchesList } from "../src/domain/project.ts";
import { desktopFile, GATHERER_ID, GATHERER_URL } from "./fixtures/desktop-deck.ts";

const DATE = "2027-01-01T10:00:00.000Z";
const read = (text = desktopFile(), name = "Mon deck.json") => {
  const result = readDesktopDeck(text, name, DATE);
  if (result.kind !== "ok") throw new Error("Deck refusé");
  const deck = parseExportText(result.text);
  if (deck.kind !== "ok") throw new Error(`Refusé par Vault : ${deck.kind}`);
  return { ...result, deck, entries: deck.snapshot.entries };
};
const entry = (name: string) => {
  const found = read().entries.find(({ line }) => line.name === name);
  if (!found) throw new Error(`${name} absente`);
  return found;
};

describe("76 : un deck de l'application de bureau", () => {
  it("se reconnaît à son début, pas un deck de Vault ni une sauvegarde", async () => {
    expect(await isDesktopDeck(new Blob([desktopFile()]))).toBe(true);
    for (const other of ['{"version":1,"name":"a"}', '{"vault":1}', "", "[]"])
      expect(await isDesktopDeck(new Blob([other]))).toBe(false);
  });

  it("garde le nom du fichier, l'ordre, les groupes et les quantités, zéro compris", () => {
    const { deck, entries } = read();
    expect(deck.name).toBe("Mon deck");
    expect(entries.map(({ line }) => [line.quantity, line.name, line.section])).toEqual([
      [1, "Chef essai", "commander"],
      [3, "Anneau essai", "main"],
      [1, "Jour // Nuit", "main"],
      [1, "Carte perso", "main"],
      [0, "Objet essai", "main"],
      [2, "Plan B", "sideboard"],
      [2, "Jeton essai", "tokens"],
    ]);
    expect(matchesList(deck.snapshot.text, entries)).toBe(true);
    expect(deck.snapshot.printChoices).toEqual({
      sideboard: true,
      maybeboard: false,
      tokens: true,
    });
  });

  it("reprend l'édition et la langue choisies, et un visuel par exemplaire", () => {
    expect(entry("Chef essai").card).toMatchObject({ id: "s2", set: "def", lang: "fr" });
    const ring = entry("Anneau essai");
    expect(ring.card).toMatchObject({
      id: `gatherer:${GATHERER_ID}`,
      oracleId: "o-Anneau essai",
      name: "Anneau essai",
      set: "xyz",
      number: "42",
      faces: [{ originalUrl: GATHERER_URL, parts: [{ manaCost: "{1}" }] }],
    });
    expect(ring.alternates?.map(({ id }) => id)).toEqual(["s1"]);
    expect(ring.copyChoices).toEqual([0, 1]);
  });

  it("reprend un recto et un verso d'éditions différentes, et la seule face à imprimer", () => {
    const { card, onlyFace } = entry("Jour // Nuit");
    expect(card?.faces.map(({ originalUrl }) => originalUrl)).toEqual([
      "https://cards.scryfall.io/png/d1-Jour.png",
      "https://cards.scryfall.io/png/d2-Nuit.png",
    ]);
    expect(card?.back?.set).toBe("bbb");
    expect(onlyFace).toBe(1);
  });

  it("dit les images restées sur le PC, et montre le visuel officiel s'il existe", () => {
    expect(read().lost).toBe(2);
    expect(entry("Carte perso").card).toBeNull();
    expect(entry("Objet essai").card?.id).toBe("s3");
    expect(entry("Objet essai").fallback).toBe(false);
    // Une image d'attente n'est pas une image de la personne : une autre édition la remplace.
    expect(entry("Plan B")).toMatchObject({ card: { id: "s4" }, fallback: true });
    expect(read(desktopFile({ custom_back: "file:///dos.png" })).hasOwnBack).toBe(true);
  });

  it("une liste jamais préparée arrive telle quelle", () => {
    const { deck } = read(desktopFile({ deck: null, source: "2 Plan B" }));
    expect(deck.snapshot).toMatchObject({ text: "2 Plan B", status: "idle", entries: [] });
  });

  it("refuse un fichier abîmé, vide ou d'une quantité impossible", () => {
    const bad = { kind: "card", name: "Plan B", quantity: 501, candidates: [] };
    for (const text of [
      desktopFile().slice(0, -40),
      desktopFile({ deck: null }),
      desktopFile({ deck: { cards: [], tokens: [] } }),
      desktopFile({ deck: { cards: [bad], tokens: [] } }),
    ])
      expect(readDesktopDeck(text, "a.json", DATE)).toEqual({ kind: "invalid" });
  });
});
