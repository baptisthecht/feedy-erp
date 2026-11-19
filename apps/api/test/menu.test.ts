/** Le menu de l'équipe est rangé par app vendue : ses groupes portent les noms du socle et des neuf apps. */
import { OFFRES, SOCLE } from "@feedy/core";
import { expect, test } from "vitest";
import { SECTIONS } from "../../staff/src/lots/types";

test("les groupes du menu sont le socle, les neuf apps vendues, puis les réglages", () => {
  expect([...SECTIONS]).toEqual([SOCLE.nom, ...OFFRES.map((o) => o.nom), "Réglages"]);
});
