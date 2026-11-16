/** Le découpage commercial (packages/core/src/offres.ts) doit rester cohérent avec les manifestes : c'est ce test qui l'empêche de dériver. */
import { OFFRES, offreDuModule, SOCLE } from "@feedy/core";
import { describe, expect, it } from "vitest";
import { MANIFESTES } from "../src/apps/manifestes.js";

describe("le socle et les neuf apps vendues", () => {
  const cles = MANIFESTES.map((m) => m.cle), ranges = [SOCLE, ...OFFRES].flatMap((o) => o.modules);
  it("chaque module est rangé une fois et une seule, et rien d'inconnu n'est vendu", () => {
    expect([...ranges].sort()).toEqual([...cles].sort());
    expect(new Set(ranges).size).toBe(ranges.length);
    expect(OFFRES).toHaveLength(9);
  });
  it("un module n'a besoin que du socle ou de modules de sa propre app : une app se vend seule", () => {
    const soucis = MANIFESTES.flatMap((m) => (m.besoinDe ?? []).filter((b) => !SOCLE.modules.includes(b) && offreDuModule(b)?.cle !== offreDuModule(m.cle)?.cle).map((b) => `${m.cle} (${offreDuModule(m.cle)?.nom}) a besoin de ${b} (${offreDuModule(b)?.nom})`));
    expect(soucis).toEqual([]);
  });
  it("les modules toujours actifs et ceux de l'encaissement sont dans le socle", () => {
    for (const m of MANIFESTES.filter((x) => x.toujoursActive)) expect(SOCLE.modules).toContain(m.cle);
    for (const c of ["carte", "plan-de-salle", "prise-de-commande", "ecran-cuisine", "addition", "service"]) expect(SOCLE.modules).toContain(c);
  });
});
