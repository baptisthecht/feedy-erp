import { describe, expect, it } from "vitest";
import { calculerFormules, type DonneesFormules, formulesPourClients, lignesDeFormule, titreFormule, verifierFormule } from "../src/apps/carte/formules.calcul.js";
import type { PlatVu } from "../src/apps/carte/vue.js";
import { Refus } from "../src/socle/erreurs.js";

const plat = (id: string, nom: string, surPlace: number, o: { commandable?: boolean; emporter?: number } = {}) => ({
  id, nom, description: "", prix: { surPlace, emporter: o.emporter ?? surPlace, livraison: surPlace }, familleTva: "plat", allergenes: [], allergenesRenseignes: false,
  commandable: o.commandable ?? true, groupes: [{ id: "g", nom: "Cuisson", choixMin: 0, choixMax: 1, options: [{ id: "o1", nom: "Saignant", supplement: 0, disponible: true, allergenes: [], ingredientId: "i" }, { id: "o2", nom: "Bleu", supplement: 0, disponible: false, allergenes: [], ingredientId: "j" }] }],
}) as unknown as PlatVu;
const erreur = (fn: () => unknown): Refus => { try { fn(); } catch (e) { if (e instanceof Refus) return e; throw e; } throw new Error("Aurait dû être refusé."); };

const plats = [plat("soupe", "Soupe", 800), plat("salade", "Salade", 900), plat("steak", "Entrecôte", 2200), plat("poisson", "Dos de cabillaud", 2000), plat("mousse", "Mousse au chocolat", 700), plat("cafe", "Café gourmand", 900, { commandable: false })];
const donnees = (surcharge: Partial<DonneesFormules["formules"][number]> = {}): DonneesFormules => ({
  formules: [{ id: "midi", nom: "Menu du midi", description: "", prixSurPlace: 2200, prixEmporter: null, prixLivraison: null, enVente: true, ordre: 1, ...surcharge }],
  etapes: [{ id: "e1", formuleId: "midi", nom: "Entrée", choix: 1, ordre: 0 }, { id: "e2", formuleId: "midi", nom: "Plat", choix: 1, ordre: 1 }, { id: "e3", formuleId: "midi", nom: "Dessert", choix: 1, ordre: 2 }],
  choix: [
    { id: "c1", etapeId: "e1", platId: "soupe", supplement: 0, ordre: 0 }, { id: "c2", etapeId: "e1", platId: "salade", supplement: 0, ordre: 1 },
    { id: "c3", etapeId: "e2", platId: "steak", supplement: 400, ordre: 0 }, { id: "c4", etapeId: "e2", platId: "poisson", supplement: 0, ordre: 1 },
    { id: "c5", etapeId: "e3", platId: "mousse", supplement: 0, ordre: 0 }, { id: "c6", etapeId: "e3", platId: "cafe", supplement: 0, ordre: 1 },
  ],
});
const midi = (d = donnees(), p = plats) => calculerFormules(d, p)[0]!;

describe("ce qui est commandable, et pourquoi", () => {
  it("une formule en vente, dans ses horaires, avec assez de plats à chaque étape, est commandable", () => {
    const f = midi();
    expect(f).toMatchObject({ etat: "en-vente", commandable: true, raison: null, prix: { surPlace: 2200, emporter: 2200, livraison: 2200 } });
    expect(f.etapes.map((e) => e.nom)).toEqual(["Entrée", "Plat", "Dessert"]);
  });
  it("un plat épuisé ou désactivé disparaît des choix de l'étape, et l'équipe voit qu'il est retiré", () => {
    const dessert = midi().etapes[2]!;
    expect(dessert.plats.map((p) => p.nom)).toEqual(["Mousse au chocolat"]);
    expect(dessert.indisponibles).toEqual([{ platId: "cafe", nom: "Café gourmand" }]);
  });
  it("une étape sans plat commandable rend la formule indisponible, et le dit", () => {
    const f = midi(donnees(), plats.map((p) => (p.id === "mousse" ? { ...p, commandable: false } : p)));
    expect(f).toMatchObject({ etat: "indisponible", commandable: false, raison: "Le menu du midi n'est pas disponible : il n'y a plus de dessert." });
  });
  it("élide devant une voyelle, et nomme toutes les étapes vides", () => {
    const f = midi(donnees(), plats.map((p) => (["soupe", "salade", "mousse"].includes(p.id) ? { ...p, commandable: false } : p)));
    expect(f.raison).toBe("Le menu du midi n'est pas disponible : il n'y a plus d'entrée ni plus de dessert.");
  });
  it("un plat à la Corbeille (absent de la carte) n'est plus proposé", () => {
    expect(midi(donnees(), plats.filter((p) => p.id !== "soupe")).etapes[0]!.plats.map((p) => p.nom)).toEqual(["Salade"]);
  });
  it("une étape qui demande deux choix en veut deux", () => {
    const d = donnees(); d.etapes[0]!.choix = 2;
    expect(midi(d).etat).toBe("en-vente");
    expect(midi(d, plats.map((p) => (p.id === "soupe" ? { ...p, commandable: false } : p))).raison).toBe("Le menu du midi n'est pas disponible : il n'y a plus assez de choix pour « Entrée ».");
  });
  it("hors de ses horaires, ou retirée de la vente, elle n'est pas commandable", () => {
    const horaire = { jours: [1, 2, 3, 4, 5], de: "12:00", a: "14:30" };
    const d = (m: { jour: number; heure: string }) => ({ ...donnees({ disponibilite: horaire }), maintenant: m });
    expect(midi(d({ jour: 3, heure: "13:00" })).etat).toBe("en-vente");
    expect(midi(d({ jour: 3, heure: "19:00" })).etat).toBe("hors-horaire");
    expect(midi(d({ jour: 6, heure: "13:00" })).etat).toBe("hors-horaire");
    expect(midi(donnees({ enVente: false })).etat).toBe("masque");
  });
  it("une formule sans étape n'est pas commandable", () => {
    expect(calculerFormules({ formules: donnees().formules, etapes: [], choix: [] }, plats)[0]!.commandable).toBe(false);
  });
  it("nomme la formule avec son article", () => {
    expect(titreFormule("Menu enfant")).toBe("Le menu enfant");
    expect(titreFormule("Formule express")).toBe("La formule express");
    expect(titreFormule("Le Grand Tour")).toBe("Le Grand Tour");
  });
  it("le client ne voit que les formules commandables, sans plat retiré ni option indisponible", () => {
    const vues = formulesPourClients([midi(), midi(donnees({ enVente: false }))]);
    expect(vues).toHaveLength(1);
    expect(vues[0]!.etapes[2]!.plats.map((p) => p.nom)).toEqual(["Mousse au chocolat"]);
    expect(vues[0]!.etapes[0]!.plats[0]!.groupes[0]!.options.map((o) => o.nom)).toEqual(["Saignant"]);
    expect(JSON.stringify(vues)).not.toContain("disponible\":");
  });
});

describe("la répartition du prix sur les lignes", () => {
  const choisir = (...x: [string, string][]) => x.map(([etapeId, platId]) => ({ etapeId, platId }));
  it("entrée + plat à 22,00 € : la somme des lignes fait exactement 22,00 €", () => {
    const d = donnees(); d.etapes.pop(); d.etapes.pop(); // « entrée + plat » : seulement l'étape 1 ci-dessous
    const f = calculerFormules({ ...d, etapes: [{ id: "e1", formuleId: "midi", nom: "Entrée", choix: 1, ordre: 0 }, { id: "e2", formuleId: "midi", nom: "Plat", choix: 1, ordre: 1 }] }, plats)[0]!;
    const l = lignesDeFormule(f, choisir(["e1", "soupe"], ["e2", "poisson"]), "sur-place");
    expect(l.map((x) => x.platId)).toEqual(["soupe", "poisson"]);
    expect(l.reduce((a, x) => a + x.part, 0)).toBe(2200);
    expect(l.map((x) => x.part)).toEqual([629, 1571]); // 2200 × 800/2800 = 628,57 et 2200 × 2000/2800 = 1571,43
  });
  it("ne perd jamais un centime, quel que soit le nombre de lignes", () => {
    const f = midi();
    for (const prix of [1, 2, 3, 999, 2201, 3333]) {
      const g = { ...f, prix: { surPlace: prix, emporter: prix, livraison: prix } };
      const l = lignesDeFormule(g, choisir(["e1", "soupe"], ["e2", "steak"], ["e3", "mousse"]), "sur-place");
      expect(l.reduce((a, x) => a + x.part, 0)).toBe(prix);
    }
  });
  it("le supplément reste sur la ligne du plat, hors de la répartition", () => {
    const l = lignesDeFormule(midi(), choisir(["e1", "soupe"], ["e2", "steak"], ["e3", "mousse"]), "sur-place");
    expect(l.find((x) => x.platId === "steak")).toMatchObject({ supplement: 400 });
    expect(l.reduce((a, x) => a + x.part, 0)).toBe(2200);
    expect(l.reduce((a, x) => a + x.part + x.supplement, 0)).toBe(2600);
  });
  it("à emporter, le prix de la formule et le prix à la carte sont ceux du canal", () => {
    const f = midi(donnees({ prixEmporter: 2000 }), plats.map((p) => (p.id === "soupe" ? plat("soupe", "Soupe", 800, { emporter: 600 }) : p)));
    const l = lignesDeFormule(f, choisir(["e1", "soupe"], ["e2", "poisson"], ["e3", "mousse"]), "emporter");
    expect(l[0]!.prixCarte).toBe(600);
    expect(l.reduce((a, x) => a + x.part, 0)).toBe(2000);
  });
  it("des plats tous à zéro se partagent à parts égales", () => {
    const f = midi(donnees(), plats.map((p) => ({ ...p, prix: { surPlace: 0, emporter: 0, livraison: 0 } }) as PlatVu));
    expect(lignesDeFormule(f, choisir(["e1", "soupe"], ["e2", "steak"], ["e3", "mousse"]), "sur-place").map((x) => x.part)).toEqual([734, 733, 733]);
  });
  it("refuse une étape sans choix, un choix en trop, un doublon, un plat inconnu ou retiré", () => {
    const f = midi();
    expect(erreur(() => lignesDeFormule(f, choisir(["e1", "soupe"], ["e2", "steak"]), "sur-place")).code).toBe("choix-manquant");
    expect(erreur(() => lignesDeFormule(f, choisir(["e1", "soupe"], ["e1", "salade"], ["e2", "steak"], ["e3", "mousse"]), "sur-place")).code).toBe("choix-en-trop");
    expect(erreur(() => lignesDeFormule(f, choisir(["e1", "soupe"], ["e2", "mousse"], ["e3", "mousse"]), "sur-place")).code).toBe("choix-inconnu");
    expect(erreur(() => lignesDeFormule(f, choisir(["e1", "soupe"], ["e2", "steak"], ["e3", "cafe"]), "sur-place"))).toMatchObject({ code: "plat-indisponible", message: "Café gourmand n'est plus disponible pour « Dessert »." });
    expect(erreur(() => lignesDeFormule(f, [...choisir(["e1", "soupe"], ["e2", "steak"], ["e3", "mousse"]), { etapeId: "autre", platId: "soupe" }], "sur-place")).code).toBe("choix-inconnu");
    const d = donnees(); d.etapes[0]!.choix = 2;
    expect(erreur(() => lignesDeFormule(midi(d), choisir(["e1", "soupe"], ["e1", "soupe"], ["e2", "steak"], ["e3", "mousse"]), "sur-place")).code).toBe("choix-en-double");
  });
});

describe("la saisie d'une formule", () => {
  const ok = { nom: "Menu enfant", prixSurPlace: 1200, etapes: [{ nom: "Plat", plats: [{ platId: "a" }] }] };
  it("accepte une formule complète", () => { expect(() => verifierFormule(ok)).not.toThrow(); });
  it("refuse un nom ou un prix manquant, un prix invalide, une disponibilité invalide", () => {
    expect(erreur(() => verifierFormule({ ...ok, nom: " " })).code).toBe("nom-manquant");
    expect(erreur(() => verifierFormule({ nom: "X", etapes: ok.etapes } as never)).code).toBe("prix-manquant");
    expect(erreur(() => verifierFormule({ ...ok, prixSurPlace: 12.5 })).code).toBe("prix-invalide");
    expect(erreur(() => verifierFormule({ ...ok, disponibilite: { de: "14:00", a: "12:00" } })).code).toBe("disponibilite-invalide");
  });
  it("refuse une formule sans étape, une étape sans nom ou sans plat, ou qui demande plus qu'elle ne propose", () => {
    expect(erreur(() => verifierFormule({ ...ok, etapes: [] })).code).toBe("etapes-manquantes");
    expect(erreur(() => verifierFormule({ ...ok, etapes: [{ nom: " ", plats: [{ platId: "a" }] }] })).code).toBe("etape-invalide");
    expect(erreur(() => verifierFormule({ ...ok, etapes: [{ nom: "Plat", plats: [] }] })).code).toBe("etape-sans-plat");
    expect(erreur(() => verifierFormule({ ...ok, etapes: [{ nom: "Plat", choix: 2, plats: [{ platId: "a" }] }] })).code).toBe("etape-invalide");
    expect(erreur(() => verifierFormule({ ...ok, etapes: [{ nom: "Plat", plats: [{ platId: "a", supplement: -1 }] }] })).code).toBe("prix-invalide");
  });
});
