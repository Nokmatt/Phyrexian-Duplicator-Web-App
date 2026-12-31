import { expect, test } from "vitest";
import { readPrintings, readTotalPages } from "../aide/gatherer.ts";
import {
  cardJson,
  HASH_A,
  HASH_B,
  HASH_C,
  HASH_D,
  imageUrl,
  pageFromCards,
  pageFromPushes,
} from "./fixtures/gatherer.ts";

test("E1 : readPrintings rend une édition française avec ses champs et sa face", () => {
  const printings = readPrintings(pageFromCards(cardJson()));
  expect(printings).toEqual([
    {
      id: "res-1",
      name: "Pétition de la phénix",
      oracleName: "Phyrexian Petition",
      set: "TST",
      setName: "Test Set",
      number: "42",
      lang: "fr",
      releasedAt: "2026-11-13",
      faces: [{ name: "Pétition de la phénix", file: `medium/${HASH_A}.png` }],
    },
  ]);
});

test("E1 : readPrintings rend une édition anglaise avec lang en", () => {
  const printings = readPrintings(
    pageFromCards(
      cardJson({
        resourceId: "res-en",
        instanceName: "Phyrexian Petition",
        languageCode: "en-us",
        imageUrls: { default: imageUrl(HASH_B) },
      }),
    ),
  );
  expect(printings).toHaveLength(1);
  expect(printings[0]?.lang).toBe("en");
  expect(printings[0]?.faces[0]?.file).toBe(`medium/${HASH_B}.png`);
});

test("E1 : readPrintings ajoute la deuxième face d'une carte Doublefaced", () => {
  const printings = readPrintings(
    pageFromCards(
      cardJson({
        compositeCard: {
          compositeType: "Doublefaced",
          instanceName: "Face arrière",
          imageUrls: { default: imageUrl(HASH_C) },
        },
      }),
    ),
  );
  expect(printings[0]?.faces).toEqual([
    { name: "Pétition de la phénix", file: `medium/${HASH_A}.png` },
    { name: "Face arrière", file: `medium/${HASH_C}.png` },
  ]);
});

test("E1 : readPrintings ignore le composite d'un autre type que Doublefaced", () => {
  const printings = readPrintings(
    pageFromCards(
      cardJson({
        compositeCard: {
          compositeType: "Split",
          instanceName: "Autre",
          imageUrls: { default: imageUrl(HASH_C) },
        },
      }),
    ),
  );
  expect(printings[0]?.faces).toHaveLength(1);
});

test("E1 : readPrintings garde la même carte une seule fois", () => {
  const card = cardJson();
  const printings = readPrintings(pageFromCards(card, card));
  expect(printings).toHaveLength(1);
  expect(printings[0]?.id).toBe("res-1");
});

test("E1 : readPrintings lit un objet coupé entre deux push", () => {
  const card = cardJson();
  const cut = Math.floor(card.length / 2);
  const printings = readPrintings(pageFromPushes(card.slice(0, cut), card.slice(cut)));
  expect(printings).toHaveLength(1);
  expect(printings[0]?.id).toBe("res-1");
});

test("E1 : readPrintings tolère accolades et guillemets dans un texte", () => {
  const printings = readPrintings(
    pageFromCards(
      cardJson({
        text: 'Texte {avec} "guillemets" et \\ fin',
        resourceId: "res-text",
      }),
    ),
  );
  expect(printings).toHaveLength(1);
  expect(printings[0]?.id).toBe("res-text");
});

test("E2 : readTotalPages rend le nombre de pages présent", () => {
  expect(readTotalPages(pageFromPushes('{"totalPages":7}'))).toBe(7);
});

test("E2 : readTotalPages rend 1 quand le nombre de pages est absent", () => {
  expect(readTotalPages(pageFromCards(cardJson()))).toBe(1);
});

test("E2 : readTotalPages rend 1 sur une page vide", () => {
  expect(readTotalPages("")).toBe(1);
});

test("E3 : readPrintings rend un tableau vide sur une page vide", () => {
  expect(readPrintings("")).toEqual([]);
});

test("E3 : readPrintings ignore un push au JSON abîmé et garde les autres", () => {
  const html = `self.__next_f.push([1,"abîmé {");\n${pageFromCards(cardJson())}`;
  const printings = readPrintings(html);
  expect(printings).toHaveLength(1);
});

test("E3 : readPrintings ignore une carte sans imageUrls", () => {
  const card = cardJson({ resourceId: "res-noimg" });
  const without = card.replace(/"imageUrls":\{[^}]*\}/, '"imageUrls":{}');
  expect(readPrintings(pageFromCards(without))).toEqual([]);
});

test("E3 : readPrintings ignore une carte dont l'image n'est pas une URL Gatherer valide", () => {
  const printings = readPrintings(
    pageFromCards(
      cardJson({
        resourceId: "res-badimg",
        imageUrls: { default: "https://example.invalid/carte.png" },
      }),
    ),
  );
  expect(printings).toEqual([]);
});

test("E3 : readPrintings ignore un objet coupé sans fin", () => {
  expect(readPrintings(pageFromPushes('{"resourceId":"res-1","instanceName":"Incom'))).toEqual([]);
});

test("E3 : readPrintings ignore une carte sans image valide mais garde les autres", () => {
  const printings = readPrintings(
    pageFromCards(
      cardJson({ resourceId: "res-bad", imageUrls: { default: imageUrl("xyz") } }),
      cardJson({ resourceId: "res-good", imageUrls: { default: imageUrl(HASH_D) } }),
    ),
  );
  expect(printings.map((printing) => printing.id)).toEqual(["res-good"]);
});
