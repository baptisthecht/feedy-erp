import { describe, expect, it } from "vitest";
import { ouverture, verifierHoraires } from "./horaires.js";

const H = { "2": [["12:00", "14:30"], ["19:00", "22:30"]], "7": [["12:00", "15:00"]] } as Record<string, [string, string][]>;
describe("horaires", () => {
  it("dit si le restaurant est ouvert, et jusqu'à quand", () => {
    expect(ouverture(H, [], { date: "2026-11-17", jour: 2, heure: "13:00" })).toEqual({ ouvert: true, raison: null, jusqua: "14:30" });
    expect(ouverture(H, [], { date: "2026-11-17", jour: 2, heure: "14:30" })).toMatchObject({ ouvert: false });
    expect(ouverture(H, [], { date: "2026-11-16", jour: 1, heure: "13:00" })).toMatchObject({ ouvert: false });
    expect(ouverture(undefined, [], { date: "2026-11-16", jour: 1, heure: "13:00" })).toBeNull();
  });
  it("une fermeture exceptionnelle passe avant les horaires", () => {
    const f = [{ du: "2026-12-24", au: "2026-12-26", raison: "Fêtes de fin d'année" }];
    expect(ouverture(H, f, { date: "2026-12-25", jour: 2, heure: "13:00" })).toEqual({ ouvert: false, raison: "Fêtes de fin d'année", jusqua: "2026-12-26" });
    expect(ouverture(H, f, { date: "2026-12-27", jour: 7, heure: "13:00" })).toMatchObject({ ouvert: true });
  });
  it("refuse des horaires qui ne tiennent pas debout", () => {
    expect(verifierHoraires(H, [])).toBeNull();
    expect(verifierHoraires({ "2": [["14:00", "12:00"]] }, undefined)).toBe("Un service doit finir après avoir commencé.");
    expect(verifierHoraires({ "2": [["12:00", "15:00"], ["14:00", "22:00"]] }, undefined)).toBe("Deux services d'un même jour se chevauchent.");
    expect(verifierHoraires({ "8": [] }, undefined)).toBe("Les horaires sont mal formés.");
    expect(verifierHoraires({ "2": [["midi", "14:00"]] }, undefined)).toBe("Indiquez les heures sous la forme 12:00.");
    expect(verifierHoraires(undefined, [{ du: "2026-12-26", au: "2026-12-24" }])).toBe("Une fermeture a une date de début et une date de fin, dans cet ordre.");
  });
});
