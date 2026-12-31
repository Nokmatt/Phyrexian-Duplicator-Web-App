import { describe, expect, it } from "vitest";

import { csvToDeckList, readDeckFile } from "../src/domain/deck-file.ts";
import { parseDecklist } from "../src/domain/decklist.ts";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe("readDeckFile", () => {
  it("E5: lit un UTF-8 sans marque de début", () => {
    expect(readDeckFile(utf8("4 Sol Ring"))).toEqual({ ok: true, text: "4 Sol Ring" });
  });

  it("E5: lit un UTF-8 avec marque de début", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("4 Sol Ring")]);
    expect(readDeckFile(bytes)).toEqual({ ok: true, text: "4 Sol Ring" });
  });

  it("E5: lit un UTF-16 LE avec marque", () => {
    const encoded = new TextEncoder().encode("4 Sol Ring");
    const bytes = new Uint8Array(2 + encoded.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    encoded.forEach((byte, index) => {
      bytes[2 + index * 2] = byte;
    });
    expect(readDeckFile(bytes)).toEqual({ ok: true, text: "4 Sol Ring" });
  });

  it("E5: lit un UTF-16 BE avec marque", () => {
    const encoded = new TextEncoder().encode("4 Sol Ring");
    const bytes = new Uint8Array(2 + encoded.length * 2);
    bytes[0] = 0xfe;
    bytes[1] = 0xff;
    encoded.forEach((byte, index) => {
      bytes[2 + index * 2 + 1] = byte;
    });
    expect(readDeckFile(bytes)).toEqual({ ok: true, text: "4 Sol Ring" });
  });

  it("E5: retombe sur Windows-1252 pour un accent latin-1", () => {
    const bytes = new Uint8Array([
      0x34, 0x20, 0x43, 0x6f, 0x74, 0x65, 0xe9, 0x20, 0x44, 0x65, 0x20, 0x4c, 0x61, 0x6e, 0x74,
      0x65, 0x72, 0x72, 0x65,
    ]);
    expect(readDeckFile(bytes)).toEqual({ ok: true, text: "4 Coteé De Lanterre" });
  });

  it("E4: refuse un fichier vide ou ne contenant que des espaces", () => {
    expect(readDeckFile(new Uint8Array())).toEqual({ ok: false, reason: "empty" });
    expect(readDeckFile(utf8("  \n "))).toEqual({ ok: false, reason: "empty" });
  });

  it("E4: refuse un fichier de plus de 1 000 000 de caractères", () => {
    expect(readDeckFile(utf8("a".repeat(1_000_001)))).toEqual({ ok: false, reason: "tooLarge" });
    expect(readDeckFile(utf8("a".repeat(1_000_000))).ok).toBe(true);
  });

  it("E4: refuse une image renommée en .txt (octet nul hors UTF-16)", () => {
    const pngHeader = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    expect(readDeckFile(pngHeader)).toEqual({ ok: false, reason: "notText" });
  });
});

describe("csvToDeckList", () => {
  it("E6: convertit Count,Name en lignes de liste", () => {
    expect(csvToDeckList("Count,Name\n4,Sol Ring\n1,Island")).toBe("4 Sol Ring\n1 Island");
  });

  it("E6: convertit Quantity,Card Name en lignes de liste", () => {
    expect(csvToDeckList("Quantity,Card Name\n2,Sol Ring")).toBe("2 Sol Ring");
  });

  it("E6: lit un nom entre guillemets avec une virgule", () => {
    expect(csvToDeckList('Count,Name\n1,"Séance, la"')).toBe("1 Séance, la");
  });

  it("E6: garde extension et numéro dans l'ordre des colonnes inversé", () => {
    expect(csvToDeckList("Name,Collector Number,Edition,Count\nSol Ring,396,CMM,1")).toBe(
      "1 Sol Ring (CMM) 396",
    );
  });

  it("E6: renvoie null pour un texte qui n'est pas un CSV de deck", () => {
    expect(csvToDeckList("4 Sol Ring\n1 Island")).toBeNull();
    expect(csvToDeckList("Count,Name")).toBeNull();
  });

  it("E6: les points-virgules d'un tableur français, et la liste écrite se relit sans perte", () => {
    const text = csvToDeckList('Quantity;Name;Set;Collector Number\n2;"Sol Ring";cmm;396');
    expect(text).toBe("2 Sol Ring (CMM) 396");
    expect(parseDecklist(text ?? "").entries).toMatchObject([
      { quantity: 2, name: "Sol Ring", set: "cmm", number: "396" },
    ]);
  });

  it("E6: un nom d'extension entier est laissé de côté, avec son numéro", () => {
    const text = csvToDeckList("Count,Name,Edition,Collector Number\n1,Opt,Commander Masters,12");
    expect(text).toBe("1 Opt");
  });
});
