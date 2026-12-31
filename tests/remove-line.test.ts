import { describe, expect, it } from "vitest";
import { parseDecklist } from "../src/domain/decklist.ts";
import { findLine, removeLine } from "../src/domain/remove-line.ts";

describe("removeLine", () => {
  it("E4 : retire une ligne au milieu sans toucher aux autres", () => {
    expect(removeLine("1 Sol Ring\n2 Lightning Bolt\n3 Island", 2)).toBe("1 Sol Ring\n3 Island");
  });
  it("E4 : retire la première et la dernière ligne", () => {
    expect(removeLine("1 Sol Ring\n2 Island", 1)).toBe("2 Island");
    expect(removeLine("1 Sol Ring\n2 Island", 2)).toBe("1 Sol Ring");
  });
  it("E4 : retire la seule ligne", () => {
    expect(removeLine("1 Sol Ring", 1)).toBe("");
  });
  it("E5 : préserve les retours à la ligne Windows", () => {
    expect(removeLine("1 Sol Ring\r\n2 Island\r\n3 Forest", 2)).toBe("1 Sol Ring\r\n3 Forest");
  });
  it("E5 : laisse le texte intact hors limites", () => {
    expect(removeLine("1 Sol Ring", 0)).toBe("1 Sol Ring");
    expect(removeLine("1 Sol Ring", 2)).toBe("1 Sol Ring");
  });
});

describe("findLine", () => {
  const island = parseDecklist("1 Sol Ring\n1 Island (CMM) 3").entries[1];
  const find = (text: string) => island && findLine(text, island);
  it("E5 : retrouve la carte à sa ligne, puis ailleurs", () => {
    expect(find("9 Island (CMM) 3\n1 Island (CMM) 3")).toBe(2);
    expect(find("1 Island (CMM) 3\n1 Sol Ring")).toBe(1);
  });
  it("E5 : ne prend ni une autre édition, ni une autre section", () => {
    expect(find("1 Sol Ring\n1 Island")).toBeUndefined();
    expect(find("Sideboard\n1 Island (CMM) 3")).toBeUndefined();
  });
});
