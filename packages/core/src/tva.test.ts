import { describe, expect, it } from "vitest";
import { ecrireTaux, repartir, tauxTva, tvaComprise } from "./tva.js";

describe("TVA", () => {
  it("donne les taux belges et français selon le produit et le lieu", () => {
    expect(tauxTva("BE", "plat", "sur-place")).toBe(120);
    expect(tauxTva("BE", "plat", "emporter")).toBe(60);
    expect(tauxTva("BE", "boisson", "sur-place")).toBe(210);
    expect(tauxTva("FR", "plat", "sur-place")).toBe(100);
    expect(tauxTva("FR", "alcool", "livraison")).toBe(200);
    expect(() => tauxTva("US", "plat", "sur-place")).toThrow();
  });
  it("calcule la TVA comprise dans un prix toutes taxes comprises", () => {
    expect(tvaComprise(1120, 120)).toBe(120);   // 11,20 € dont 1,20 € de TVA à 12 %
    expect(tvaComprise(1950, 120)).toBe(209);
    expect(tvaComprise(1055, 55)).toBe(55);
    expect(ecrireTaux(55)).toBe("5,5 %");
    expect(ecrireTaux(120)).toBe("12 %");
  });
  it("répartit un montant sans perdre un centime", () => {
    expect(repartir(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(repartir(885, [7150, 1700])).toEqual([715, 170]);
    expect(repartir(100, [0, 0])).toEqual([0, 0]);
    for (let m = 0; m < 500; m += 13) expect(repartir(m, [3, 5, 11, 2]).reduce((a, b) => a + b, 0)).toBe(m);
  });
});
