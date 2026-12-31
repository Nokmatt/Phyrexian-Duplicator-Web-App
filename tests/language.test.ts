import { afterEach, expect, test, vi } from "vitest";
import {
  initializeLanguage,
  initialLanguage,
  loadTexts,
  readStoredLanguage,
  useLanguageStore,
} from "../src/i18n/language.ts";

const KEY = "phyrexian-foundry:language";

function stubStorage(values: Record<string, string>) {
  const stored = new Map(Object.entries(values));
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      stored.set(key, value);
    },
  });
  return stored;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useLanguageStore.setState({ language: "en", texts: null });
});

test("navigateur en japonais : la langue de départ est l'anglais", () => {
  stubStorage({});
  vi.stubGlobal("navigator", { language: "ja-JP" });
  expect(initialLanguage()).toBe("en");
});

test("navigateur en français : la langue de départ est le français", () => {
  stubStorage({});
  vi.stubGlobal("navigator", { language: "fr-CA" });
  expect(initialLanguage()).toBe("fr");
});

test("le choix gardé prime sur le navigateur", () => {
  stubStorage({ [KEY]: "fr" });
  vi.stubGlobal("navigator", { language: "en-US" });
  expect(initialLanguage()).toBe("fr");
});

test("un choix gardé illisible retombe sur le navigateur", () => {
  stubStorage({ [KEY]: "de" });
  vi.stubGlobal("navigator", { language: "fr-FR" });
  expect(initialLanguage()).toBe("fr");
  expect(readStoredLanguage()).toBeNull();
});

test("stockage refusé : la langue de départ vient du navigateur et le changement fonctionne", async () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new DOMException("refusé", "SecurityError");
    },
    setItem: () => {
      throw new DOMException("refusé", "SecurityError");
    },
  });
  vi.stubGlobal("navigator", { language: "fr-FR" });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  expect(initialLanguage()).toBe("fr");
  await useLanguageStore.getState().setLanguage("en");
  expect(useLanguageStore.getState().language).toBe("en");
  expect(useLanguageStore.getState().texts?.layout.switchLanguage).toBe("Français");
  expect((document as unknown as { documentElement: { lang: string } }).documentElement.lang).toBe(
    "en",
  );
});

test("initializeLanguage charge et garde la langue enregistrée", async () => {
  stubStorage({ [KEY]: "fr" });
  vi.stubGlobal("navigator", { language: "en-US" });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  await expect(initializeLanguage()).resolves.toBe("fr");
  expect(useLanguageStore.getState().texts?.duplicator.prepare).toBe("Préparer les visuels");
});

test("les nombres : 1 et 2 cartes, en français et en anglais", async () => {
  const fr = await loadTexts("fr");
  const en = await loadTexts("en");
  expect(fr.duplicator.ready(1)).toBe("1 carte prête");
  expect(fr.duplicator.ready(2)).toBe("2 cartes prêtes");
  expect(en.duplicator.ready(1)).toBe("1 card ready");
  expect(en.duplicator.ready(2)).toBe("2 cards ready");
  expect(fr.export.summary(1, 1, 1)).toBe("1 carte prête · 1 face · 1 feuille A4");
  expect(en.export.summary(2, 2, 1)).toBe("2 cards ready · 2 faces · 1 A4 sheet");
  expect(fr.export.deck(100, 3, 1)).toBe(
    "100 cartes au total · 3 en plusieurs exemplaires · 1 jeton",
  );
  expect(en.export.deck(1, 0, 2)).toBe("1 card in total · 0 with several copies · 2 tokens");
  expect(en.export.missing(1)).toBe("1 card not found will not be in the PDF.");
  expect(en.export.missing(2)).toBe("2 cards not found will not be in the PDF.");
});

test("premier passage deviné : la langue n'est pas enregistrée", async () => {
  const stored = stubStorage({});
  vi.stubGlobal("navigator", { language: "fr-FR" });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  await expect(initializeLanguage()).resolves.toBe("fr");
  expect(readStoredLanguage()).toBeNull();
  expect(stored.size).toBe(0);
});

test("zéro, un et deux : pluriel anglais à zéro, singulier français à zéro", async () => {
  const fr = await loadTexts("fr");
  const en = await loadTexts("en");
  expect(en.export.progress(0, 1)).toBe("0 images of 1");
  expect(en.export.progress(1, 1)).toBe("1 image of 1");
  expect(en.export.progress(2, 3)).toBe("2 images of 3");
  expect(fr.export.progress(0, 1)).toBe("0 image sur 1");
  expect(fr.export.progress(1, 1)).toBe("1 image sur 1");
  expect(fr.export.progress(2, 3)).toBe("2 images sur 3");
  expect(en.export.summary(0, 1, 1)).toBe("0 cards ready · 1 face · 1 A4 sheet");
  expect(fr.export.summary(0, 1, 1)).toBe("0 carte prête · 1 face · 1 feuille A4");
});

test("les deux langues ont le bouton de l'autre langue", async () => {
  expect((await loadTexts("fr")).layout.switchLanguage).toBe("English");
  expect((await loadTexts("en")).layout.switchLanguage).toBe("Français");
});
