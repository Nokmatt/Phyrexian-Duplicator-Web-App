import { readFileSync } from "node:fs";
import { PDFDocument } from "@cantoo/pdf-lib";
import { expect, test, vi } from "vitest";
import { HISTORIQUE, MASSICOT, planPages } from "../src/domain/sheet.ts";
import { buildPdf } from "../src/workers/build-pdf.ts";

const files: Record<string, Uint8Array> = {
  jpg: new Uint8Array(readFileSync("tests/fixtures/card.jpg")),
  png: new Uint8Array(readFileSync("tests/fixtures/card.png")),
};
const loadImage = async (url: string) => {
  const bytes = files[url];
  if (!bytes) throw new Error("introuvable");
  return bytes;
};
const entriesOf = (urls: string[]) =>
  urls.map((url) => ({ quantity: 1, faces: [{ originalUrl: url, previewUrl: url }] }));
const pagesOf = (urls: string[]) => planPages(entriesOf(urls), HISTORIQUE);

test("10 surfaces et 2 images : 2 pages A4, chaque image chargée une seule fois", async () => {
  const load = vi.fn(loadImage);
  const onProgress = vi.fn();
  const urls = Array.from({ length: 10 }, (_, index) => (index % 2 ? "png" : "jpg"));
  const bytes = await buildPdf({ pages: pagesOf(urls), loadImage: load, onProgress });
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(2);
  expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.276, 3);
  expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.89, 3);
  expect(load).toHaveBeenCalledTimes(2);
  expect(onProgress).toHaveBeenLastCalledWith(2, 2);
});

test("le JPEG est conservé à l'octet près", async () => {
  const bytes = await buildPdf({ pages: pagesOf(["jpg"]), loadImage, onProgress() {} });
  expect(Buffer.from(bytes).includes(Buffer.from(files.jpg ?? []))).toBe(true);
});

test("une image introuvable ou un autre format arrête tout", async () => {
  await expect(
    buildPdf({ pages: pagesOf(["jpg", "absente"]), loadImage, onProgress() {} }),
  ).rejects.toThrow("introuvable");
  const text = async () => new TextEncoder().encode("<html>");
  await expect(
    buildPdf({ pages: pagesOf(["x"]), loadImage: text, onProgress() {} }),
  ).rejects.toThrow("Format d'image");
});

test("aucune page : erreur claire", async () => {
  await expect(buildPdf({ pages: [], loadImage, onProgress() {} })).rejects.toThrow("Aucune page");
});

test("le PDF demande une impression à 100 %", async () => {
  const bytes = await buildPdf({ pages: pagesOf(["jpg"]), loadImage, onProgress() {} });
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.catalog.getViewerPreferences()?.getPrintScaling()).toBe("None");
});

test("recto verso avec mire : le dos commun est chargé une fois, 2 pages par feuille", async () => {
  const load = vi.fn(async () => files.jpg ?? new Uint8Array());
  const pages = planPages(entriesOf(["jpg", "jpg"]), { ...MASSICOT, duplex: true, ruler: true });
  const bytes = await buildPdf({ pages, loadImage: load, onProgress() {} });
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  expect(load).toHaveBeenCalledTimes(2);
});

test("PDF E1 : quatre images au plus à la fois, dans le même ordre", async () => {
  let active = 0;
  let most = 0;
  const urls = Array.from({ length: 12 }, (_, index) => `carte-${index}`);
  const load = vi.fn(async (url: string) => {
    active += 1;
    most = Math.max(most, active);
    // Les premières répondent en dernier : l'ordre ne doit pas en dépendre.
    await new Promise((resolve) => setTimeout(resolve, url.endsWith("0") ? 20 : 1));
    active -= 1;
    return files.jpg ?? new Uint8Array();
  });
  const onProgress = vi.fn();
  await buildPdf({ pages: pagesOf(urls), loadImage: load, onProgress });
  expect(most).toBe(4);
  expect(load.mock.calls.map(([url]) => url)).toEqual(urls);
  expect(onProgress.mock.calls.map(([done]) => done)).toEqual(urls.map((_, index) => index + 1));
});

test("PDF E3 : l'erreur dit quelle image manque", async () => {
  const failing = buildPdf({
    pages: pagesOf(["jpg", "png", "absente"]),
    loadImage,
    onProgress() {},
  });
  await expect(failing).rejects.toMatchObject({ url: "absente" });
});
