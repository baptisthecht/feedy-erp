/** Les calculs purs de la chaîne « vente, recette, stock, coût, marge, achats » : aucun accès à la base. */
import { describe, expect, it } from "vitest";
import { appliquer, brut, calculerFiche, comparerOffres, coutDe, ecartsInventaire, ecartsReception, ecrireQuantite, haussesDePrix, passeSousLeSeuil, prixConseille, proposerCommandes, sortiesDeVente, texteCommande, tombeAZero } from "../src/apps/stocks/calcul.js";

/** Les montants s'écrivent avec des espaces insécables : on les remplace pour comparer. */
const simple = (t: string) => t.replace(/\u00a0/g, " ");
const kilo = (centimes: number) => ({ centimes, pour: 1000 });

describe("la fiche technique", () => {
  const burger = {
    prixTtc: 1800, tauxTva: 120, margeVisee: 70,
    lignes: [
      { ingredientId: "pain", nom: "Pain à burger", unite: "piece" as const, quantite: 1, rendement: 100, prix: { centimes: 240, pour: 6 } },
      { ingredientId: "boeuf", nom: "Bœuf", unite: "g" as const, quantite: 150, rendement: 100, prix: kilo(1600) },
      { ingredientId: "salade", nom: "Salade", unite: "g" as const, quantite: 40, rendement: 80, prix: kilo(400) },
    ],
    options: [
      { groupe: "Suppléments", nom: "Double cheddar", supplement: 150, ingredientId: "cheddar", ingredient: "Cheddar", unite: "g" as const, quantite: 30, rendement: 100, prix: kilo(1000) },
      { groupe: "Cuisson", nom: "À point", supplement: 0, ingredientId: null, ingredient: null, unite: null, quantite: null, rendement: 100, prix: null },
    ],
  };
  it("le coût d'un plat est la somme de ses ingrédients au dernier prix d'achat, et la marge se compte hors taxes (A20-R2, A20-F2)", () => {
    const f = calculerFiche(burger);
    // 1 pain à 2,40 € les 6 = 40 ; 150 g de bœuf à 16 € le kilo = 240 ; 40 g de salade nets, soit 50 g bruts à 4 € le kilo = 20
    expect(f.lignes.map((l) => l.cout)).toEqual([40, 240, 20]);
    expect(f.cout).toBe(300);
    expect(f.prix).toEqual({ ttc: 1800, ht: 1607, tauxTva: 120 });
    expect(f).toMatchObject({ marge: 1307, tauxMarge: 813, partCout: 187, complet: true, manquants: [] });
  });
  it("les pertes à la préparation augmentent ce qu'on sort du stock, donc le coût (A20-F5)", () => {
    expect(brut(40, 80)).toBe(50);
    expect(brut(100, 100)).toBe(100);
    expect(brut(1, 33)).toBe(4);
    expect(calculerFiche(burger).lignes[2]).toMatchObject({ quantite: 40, brut: 50, cout: 20 });
  });
  it("une option a son propre ingrédient, son coût et sa marge ; une option sans ingrédient ne coûte rien (A20-R4)", () => {
    const [cheddar, cuisson] = calculerFiche(burger).options;
    expect(cheddar).toMatchObject({ cout: 30, marge: 134 - 30 });
    expect(cuisson).toMatchObject({ cout: 0, marge: 0 });
  });
  it("dit ce qui manque tant qu'un ingrédient n'a pas sa quantité ou son prix : le coût est alors un minimum", () => {
    const f = calculerFiche({ ...burger, lignes: [burger.lignes[0]!, { ...burger.lignes[1]!, quantite: null }, { ...burger.lignes[2]!, prix: null }] });
    expect(f).toMatchObject({ cout: 40, complet: false, manquants: ["Bœuf : quantité à indiquer", "Salade : prix d'achat à indiquer"] });
  });
  it("conseille le prix le plus bas qui laisse la marge visée (A20-F7)", () => {
    expect(prixConseille(300, 70, 120)).toEqual({ ht: 1000, ttc: 1120 });
    expect(calculerFiche(burger).prixConseille).toEqual({ ht: 1000, ttc: 1120 });
    expect(calculerFiche({ ...burger, margeVisee: null }).prixConseille).toBeNull();
    // au prix conseillé, la marge visée est bien atteinte
    const p = prixConseille(333, 72, 60), f = calculerFiche({ ...burger, prixTtc: p.ttc, tauxTva: 60, lignes: [{ ...burger.lignes[1]!, quantite: 333, prix: { centimes: 1, pour: 1 } }] });
    expect(f.tauxMarge!).toBeGreaterThanOrEqual(720);
  });
});

describe("ce qu'une vente retire du stock", () => {
  const recette = {
    plats: [{ platId: "burger", ingredientId: "pain", quantite: 1 }, { platId: "burger", ingredientId: "boeuf", quantite: 150 }, { platId: "burger", ingredientId: "sel", quantite: 2 }, { platId: "salade", ingredientId: "salade", quantite: 40 }],
    options: [{ platId: "burger", groupe: "Suppléments", option: "Double cheddar", ingredientId: "cheddar", quantite: 30 }],
  };
  const suivis = new Map([["pain", 100], ["boeuf", 100], ["cheddar", 100], ["salade", 80]]);
  it("retire les ingrédients de la recette, options comprises, fois la quantité vendue (A25-R1)", () => {
    const s = sortiesDeVente([{ platId: "burger", quantite: 2, options: [{ groupe: "Suppléments", nom: "Double cheddar" }] }, { platId: "burger", quantite: 1, options: [] }], recette, suivis);
    expect(Object.fromEntries(s)).toEqual({ pain: 3, boeuf: 450, cheddar: 60 });
  });
  it("ne compte pas un ingrédient qui n'est pas suivi, et applique le rendement", () => {
    const s = sortiesDeVente([{ platId: "burger", quantite: 1, options: [] }, { platId: "salade", quantite: 3, options: [{ groupe: "Inconnu", nom: "Rien" }] }], recette, suivis);
    expect(s.has("sel")).toBe(false);
    expect(s.get("salade")).toBe(150);
  });
});

describe("le stock et sa valeur", () => {
  it("tient la valeur au coût moyen pondéré (A25-R5)", () => {
    let s = appliquer({ quantite: 0, valeur: 0 }, 10_000, { cout: 16_000, prix: null });
    expect(s).toMatchObject({ quantite: 10_000, valeur: 16_000 });
    s = appliquer(s, 10_000, { cout: 20_000, prix: kilo(1600) });
    expect(s).toMatchObject({ quantite: 20_000, valeur: 36_000 }); // coût moyen : 18 € le kilo
    s = appliquer(s, -5000, { prix: kilo(2000) });
    expect(s).toEqual({ quantite: 15_000, valeur: 27_000, valeurMouvement: -9000 });
  });
  it("le stock peut passer sous zéro : sa valeur est nulle, et la réception suivante ne valorise que ce qui reste", () => {
    let s = appliquer({ quantite: 2, valeur: 80 }, -5, { prix: { centimes: 40, pour: 1 } });
    expect(s).toMatchObject({ quantite: -3, valeur: 0 });
    s = appliquer(s, 12, { cout: 600, prix: null });
    expect(s).toMatchObject({ quantite: 9, valeur: 450, valeurMouvement: 600 });
  });
  it("une entrée sans coût (annulation, inventaire) est valorisée au coût moyen, ou au dernier prix d'achat", () => {
    expect(appliquer({ quantite: 10, valeur: 500 }, 2, { prix: null })).toEqual({ quantite: 12, valeur: 600, valeurMouvement: 100 });
    expect(appliquer({ quantite: 0, valeur: 0 }, 4, { prix: { centimes: 240, pour: 6 } })).toEqual({ quantite: 4, valeur: 160, valeurMouvement: 160 });
    expect(appliquer({ quantite: 0, valeur: 0 }, 4, { prix: null })).toEqual({ quantite: 4, valeur: 0, valeurMouvement: 0 });
  });
  it("sait quand un ingrédient tombe à zéro et quand il passe sous son seuil", () => {
    expect([tombeAZero(1, 0), tombeAZero(3, -1), tombeAZero(2, 1), tombeAZero(0, -1)]).toEqual([true, true, false, false]);
    expect([passeSousLeSeuil(12, 10, 10), passeSousLeSeuil(10, 8, 10), passeSousLeSeuil(12, 0, 10), passeSousLeSeuil(12, 5, null)]).toEqual([true, false, false, false]);
  });
  it("écrit une quantité pour qu'on la lise", () => {
    expect([ecrireQuantite(250, "g"), ecrireQuantite(1500, "g"), ecrireQuantite(750, "ml"), ecrireQuantite(1, "piece"), ecrireQuantite(12, "piece"), ecrireQuantite(5, "ml")]).toEqual(["250 g", "1,5 kg", "75 cl", "1 pièce", "12 pièces", "5 ml"]);
  });
});

describe("l'inventaire", () => {
  it("donne l'écart de chaque produit compté, en quantité et en valeur ; ce qui n'est pas compté n'est pas touché (A25-C2)", () => {
    const articles = [
      { ingredientId: "boeuf", nom: "Bœuf", unite: "g" as const, quantite: 10_000, valeur: 16_000, prix: kilo(1700) },
      { ingredientId: "pain", nom: "Pain à burger", unite: "piece" as const, quantite: 20, valeur: 800, prix: null },
      { ingredientId: "cheddar", nom: "Cheddar", unite: "g" as const, quantite: 500, valeur: 500, prix: null },
    ];
    // le bœuf est compté dans deux lieux : on additionne
    const r = ecartsInventaire(articles, [{ ingredientId: "boeuf", quantite: 6000 }, { ingredientId: "boeuf", quantite: 3000 }, { ingredientId: "pain", quantite: 24 }]);
    expect(r.ecarts).toEqual([
      { ingredientId: "boeuf", ingredient: "Bœuf", unite: "g", attendu: 10_000, compte: 9000, ecart: -1000, valeur: -1600, stock: { quantite: 9000, valeur: 14_400 } },
      { ingredientId: "pain", ingredient: "Pain à burger", unite: "piece", attendu: 20, compte: 24, ecart: 4, valeur: 160, stock: { quantite: 24, valeur: 960 } },
    ]);
    expect(r.valeur).toBe(-1440);
    expect(r.nonComptes).toEqual([{ ingredientId: "cheddar", ingredient: "Cheddar" }]);
  });
});

describe("les achats", () => {
  it("compare le prix d'un même produit chez plusieurs fournisseurs, ramené au kilo (A26-F7)", () => {
    const o = comparerOffres([{ f: "Metro", prix: 8500, facteur: 5000 }, { f: "Boucherie Dupont", prix: 1600, facteur: 1000 }, { f: "Grossiste", prix: 3200, facteur: 2000 }], "g");
    expect(o.map((x) => [x.f, x.prixRamene, x.moinsCher])).toEqual([["Boucherie Dupont", 1600, true], ["Grossiste", 1600, true], ["Metro", 1700, false]]);
    expect(comparerOffres([{ prix: 720, facteur: 6 }], "piece")[0]!.prixRamene).toBe(120);
    expect(coutDe(150, kilo(1600))).toBe(240);
  });
  it("propose une commande d'après le stock, les seuils et les ventes, chez le moins cher, en conditionnements entiers (A26-F2, A26-R3)", () => {
    const p = proposerCommandes([
      { ingredientId: "boeuf", nom: "Bœuf", unite: "g", quantite: 2000, seuil: 3000, aRecommander: 5000, consommation: 6500 },   // besoin : 3000 + 6500 - 2000 = 7500 g
      { ingredientId: "pain", nom: "Pain à burger", unite: "piece", quantite: 10, seuil: 12, aRecommander: 48, consommation: 20 }, // besoin : au moins 48
      { ingredientId: "cheddar", nom: "Cheddar", unite: "g", quantite: 900, seuil: 500, aRecommander: 1000, consommation: 300 },  // au-dessus du seuil
      { ingredientId: "poulet", nom: "Poulet", unite: "g", quantite: 0, seuil: 1000, aRecommander: null, consommation: 0 },        // personne ne le vend
      { ingredientId: "sel", nom: "Sel", unite: "g", quantite: 0, seuil: null, aRecommander: null, consommation: 0 },
    ], [
      { fournisseurId: "metro", ingredientId: "boeuf", reference: "B5", conditionnement: "colis de 5 kg", facteur: 5000, prix: 8500 },
      { fournisseurId: "dupont", ingredientId: "boeuf", reference: null, conditionnement: "kilo", facteur: 1000, prix: 1600 },
      { fournisseurId: "metro", ingredientId: "pain", reference: "P24", conditionnement: "carton de 24", facteur: 24, prix: 960 },
    ], [{ id: "dupont", nom: "Boucherie Dupont", minimum: 15_000 }, { id: "metro", nom: "Metro", minimum: 1000 }]);
    expect(p.fournisseurs).toEqual([
      { fournisseurId: "dupont", nom: "Boucherie Dupont", total: 12_800, minimum: 15_000, sousLeMinimum: true,
        lignes: [{ ingredientId: "boeuf", nom: "Bœuf", unite: "g", stock: 2000, seuil: 3000, besoin: 7500, reference: null, conditionnement: "kilo", facteur: 1000, quantite: 8, prix: 1600, total: 12_800 }] },
      { fournisseurId: "metro", nom: "Metro", total: 1920, minimum: 1000, sousLeMinimum: false,
        lignes: [{ ingredientId: "pain", nom: "Pain à burger", unite: "piece", stock: 10, seuil: 12, besoin: 48, reference: "P24", conditionnement: "carton de 24", facteur: 24, quantite: 2, prix: 960, total: 1920 }] },
    ]);
    expect(p.sansFournisseur).toEqual([{ ingredientId: "poulet", nom: "Poulet", unite: "g", stock: 0, seuil: 1000, besoin: 1000 }]);
  });
  it("prépare le texte de la commande, à envoyer ou à lire au téléphone (A26-F6)", () => {
    const t = texteCommande({ etablissement: "Le Comptoir", fournisseur: "Metro", numero: 7, note: " Livraison avant 10 h. ", lignes: [
      { ingredient: "Pain à burger", reference: "P24", conditionnement: "carton de 24", quantite: 2, prix: 960 }, { ingredient: "Bœuf", reference: null, conditionnement: "colis de 5 kg", quantite: 1, prix: 8500 }] });
    expect(t.objet).toBe("Commande n° 7 – Le Comptoir");
    expect(simple(t.texte)).toBe(["Bonjour,", "", "Voici notre commande n° 7 pour Le Comptoir :", "", "- 2 × carton de 24 de pain à burger (réf. P24)", "- 1 × colis de 5 kg de bœuf", "", "Total estimé : 104,20 € hors taxes.", "",
      "Livraison avant 10 h.", "", "Merci de nous confirmer la date de livraison.", "", "Bonne journée,", "Le Comptoir"].join("\n"));
  });
  const l = (x: Partial<Parameters<typeof ecartsReception>[0][number]>) => ({ ingredient: "Bœuf", conditionnement: "kilo", quantite: 8, prix: 1600, recue: 8, prixRecu: 1600, prixPrecedent: 1600, ...x });
  it("signale les écarts entre la commande, la livraison et la facture (A26-R2)", () => {
    expect(ecartsReception([l({})], { factureMontant: 12_800 })).toEqual([]);
    expect(ecartsReception([l({ recue: null, prixRecu: null })], { factureMontant: 5 })).toEqual([]); // rien n'est encore reçu
    const e = ecartsReception([l({ recue: 6, prixRecu: 1750 }), l({ ingredient: "Poulet", quantite: 0, recue: 2, prix: 900, prixRecu: 900 }), l({ ingredient: "Pain à burger", conditionnement: "carton de 24", recue: 0 })], { factureMontant: 13_000 });
    expect(e.map((x) => [x.sorte, x.ingredient, x.attendu, x.constate])).toEqual([["quantite", "Bœuf", 8, 6], ["prix", "Bœuf", 1600, 1750], ["non-commande", "Poulet", 0, 2], ["quantite", "Pain à burger", 8, 0], ["facture", null, 12_300, 13_000]]);
    expect(e[0]!.message).toBe("Bœuf : 8 × kilo commandé, 6 reçu.");
    expect(simple(e[4]!.message)).toBe("La facture est de 130,00 € hors taxes, la livraison reçue vaut 123,00 €.");
    // une livraison sans commande : on ne compare que la facture
    expect(ecartsReception([l({ quantite: 0, recue: 3 })], { sansCommande: true, factureMontant: 4800 })).toEqual([]);
  });
  it("repère un prix qui augmente (A26-F9)", () => {
    expect(haussesDePrix([l({ prixRecu: 1750 }), l({ ingredient: "Poulet", prixRecu: 1500 }), l({ ingredient: "Sel", prixPrecedent: null, prixRecu: 9999 }), l({ ingredient: "Pain", recue: 0, prixRecu: 9999 })]).map((h) => ({ ...h, message: simple(h.message) })))
      .toEqual([{ ingredient: "Bœuf", avant: 1600, apres: 1750, message: "Bœuf augmente : 16,00 € puis 17,50 € par kilo." }]);
  });
});
