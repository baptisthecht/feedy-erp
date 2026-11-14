import { describe, expect, it } from "vitest";
import { ecrireMontant, lireMontant, partagerEnPartsEgales, pourcentage } from "./argent.js";

describe("argent", () => {
  it("partage 88,50 € en trois parts dont la somme fait exactement 88,50 € (A04-C1)", () => {
    const parts = partagerEnPartsEgales(8850, 3);
    expect(parts).toEqual([2950, 2950, 2950]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(8850);
  });
  it("met l'écart d'arrondi sur la dernière part", () => {
    expect(partagerEnPartsEgales(10000, 3)).toEqual([3333, 3333, 3334]);
    expect(partagerEnPartsEgales(1, 3)).toEqual([0, 0, 1]);
  });
  it("garde la somme juste pour tous les totaux et toutes les tailles de table", () => {
    for (let total = 0; total <= 2000; total += 7) for (let n = 1; n <= 12; n++)
      expect(partagerEnPartsEgales(total, n).reduce((a, b) => a + b, 0)).toBe(total);
  });
  it("refuse un partage impossible", () => {
    expect(() => partagerEnPartsEgales(1000, 0)).toThrow();
    expect(() => partagerEnPartsEgales(10.5, 2)).toThrow();
    expect(() => partagerEnPartsEgales(-100, 2)).toThrow();
  });
  it("lit et écrit un montant à la française", () => {
    expect(lireMontant("88,50")).toBe(8850);
    expect(lireMontant("19.5")).toBe(1950);
    expect(lireMontant(" 1 842,50 € ")).toBe(184250);
    expect(() => lireMontant("12,345")).toThrow();
    expect(() => lireMontant("abc")).toThrow();
    expect(ecrireMontant(184250)).toBe("1 842,50 €");
    expect(ecrireMontant(5)).toBe("0,05 €");
  });
  it("calcule un pourboire de 10 % sur 42,16 €", () => {
    expect(pourcentage(4216, 10)).toBe(422);
  });
});
