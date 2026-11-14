import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyser } from "../src/apps/reglages/import.js";
import { reglesDuPays } from "../src/apps/reglages/pays.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import { Refus } from "../src/socle/erreurs.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
async function restaurant() {
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès", email: `regl${++n}-${Date.now()}@exemple.be`, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["addition", "materiel", "import", "plan-de-salle"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  return { ...r, ctx, e };
}
beforeAll(() => { f = creerFeedy(URL_APP); });
afterAll(() => f.socle.base.fermer());

describe("pays", () => {
  it("le même restaurant, en Belgique ou en France, applique les bons taux sans aucun réglage (A53-C1)", () => {
    const be = reglesDuPays("BE"), fr = reglesDuPays("fr");
    expect(be.tva.map((t) => `${t.quoi}, ${t.ou} : ${t.tauxEcrit}`)).toEqual(["Plats et repas, Sur place : 12\u00a0%", "Plats et repas, À emporter, en livraison : 6\u00a0%", "Boissons sans alcool, Sur place : 21\u00a0%", "Boissons sans alcool, À emporter : 6\u00a0%", "Boissons alcoolisées, Partout : 21\u00a0%"]);
    expect(fr.tva.map((t) => t.taux)).toEqual([100, 100, 100, 55, 200]);
    expect(be.regles.find((r) => r.cle === "caisse")!.etat).toBe("par-votre-caisse");
    expect(() => reglesDuPays("US")).toThrow();
  });
});

describe("matériel et impression", () => {
  it("un bon s'imprime tout seul à l'envoi, sur l'imprimante du bon poste ; l'imprimante vient le chercher", async () => {
    const r = await restaurant();
    const cuisine = await f.materiel.ajouter(r.ctx, r.e, { nom: "Imprimante de la cuisine", sorte: "imprimante", usage: "bons-cuisine", postes: ["chaud"] });
    const bar = await f.materiel.ajouter(r.ctx, r.e, { nom: "Imprimante du bar", sorte: "imprimante", usage: "bons-bar", postes: ["bar"] });
    const curry = await f.carte.creerPlat(r.ctx, r.e, { nom: "Curry de légumes", prixSurPlace: 1600, poste: "chaud" }), eau = await f.carte.creerPlat(r.ctx, r.e, { nom: "Eau pétillante", prixSurPlace: 700, poste: "bar", familleTva: "boisson" });
    const t = await f.plan.creerTable(r.ctx, r.e, { nom: "12" }), c = await f.plan.ouvrir(r.ctx, r.e, t.id, 2);
    await f.commandes.reglerCommande(r.ctx, r.e, c, { allergies: "fruits à coque, couvert 2" });
    await f.commandes.ajouter(r.ctx, r.e, c, { platId: curry, quantite: 2, note: "sans coriandre", couvert: 2 });
    await f.commandes.ajouter(r.ctx, r.e, c, { platId: eau });
    await f.commandes.envoyer(r.ctx, r.e, c);
    await f.socle.evenements.traiter(5000);
    const { impressions } = await f.materiel.presenter(cuisine.jeton);
    expect(impressions).toHaveLength(1);
    const lignes = impressions[0]!.contenu.split("\n");
    expect(lignes[0]).toMatch(/^TABLE 12 +\d\d:\d\d$/);
    expect(lignes).toContain("ALLERGIE : FRUITS À COQUE, COUVERT 2");
    expect(lignes).toContain("2 x Curry de légumes");
    expect(lignes).toContain("     >> sans coriandre");
    expect(impressions[0]!.contenu).not.toContain("Eau pétillante");
    expect((await f.materiel.presenter(bar.jeton)).impressions[0]!.contenu).toContain("1 x Eau pétillante");
    expect(Math.max(...lignes.map((l) => l.length))).toBeLessThanOrEqual(42);
    // une fois imprimé, le bon ne revient plus
    expect((await f.materiel.presenter(cuisine.jeton, { imprimes: [impressions[0]!.id] })).impressions).toEqual([]);
    expect((await refus(f.materiel.presenter("jeton-inconnu"))).statut).toBe(404);
  });
  it("dit l'état de chaque appareil en mots, et quoi vérifier quand l'un ne répond pas", async () => {
    const r = await restaurant();
    const a = await f.materiel.ajouter(r.ctx, r.e, { nom: "Imprimante de la salle", sorte: "imprimante", usage: "tickets" });
    await f.materiel.tester(r.ctx, r.e, a.id);
    expect((await f.materiel.liste(r.ctx, r.e))[0]).toMatchObject({ etat: "jamais-connecte", enAttente: 1, aVerifier: "Vérifiez qu'elle est allumée et branchée au réseau. 1 impression attend." });
    const essai = await f.materiel.presenter(a.jeton);
    expect(essai.impressions[0]!.contenu).toContain("l'imprimante fonctionne.");
    expect((await f.materiel.liste(r.ctx, r.e))[0]).toMatchObject({ etat: "en-ligne", aVerifier: null });
    expect((await refus(f.materiel.ajouter(r.ctx, r.e, { nom: "Sans usage", sorte: "imprimante" }))).code).toBe("usage-manquant");
    expect((await refus(f.materiel.ajouter(r.ctx, r.e, { nom: "Imprimante de la salle", sorte: "imprimante", usage: "tickets" }))).code).toBe("nom-pris");
    expect(a.jeton).toMatch(/^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}$/); // un code qu'on recopie sans se tromper
    await f.materiel.regler(r.ctx, r.e, a.id, { nom: "Imprimante du comptoir" });
    expect((await f.materiel.liste(r.ctx, r.e))[0]!.nom).toBe("Imprimante du comptoir");
    await f.materiel.retirer(r.ctx, r.e, a.id);
    expect(await f.materiel.liste(r.ctx, r.e)).toEqual([]);
  });
  it("le ticket porte les mentions du pays et la TVA par taux, sur 42 caractères", async () => {
    const r = await restaurant();
    await f.socle.comptes.regler(r.ctx, r.e, { adresse: "Rue du Marché aux Herbes 14", codePostal: "1000", ville: "Bruxelles", numeroEntreprise: "BE 0123.456.789" });
    const plat = await f.carte.creerPlat(r.ctx, r.e, { nom: "Blanquette de veau à l'ancienne, riz pilaf et carottes fanes", prixSurPlace: 1700 }), vin = await f.carte.creerPlat(r.ctx, r.e, { nom: "Côtes-du-rhône", prixSurPlace: 650, familleTva: "alcool" });
    const t = await f.plan.creerTable(r.ctx, r.e, { nom: "7" }), c = await f.plan.ouvrir(r.ctx, r.e, t.id, 2);
    await f.commandes.ajouter(r.ctx, r.e, c, { platId: plat });
    await f.commandes.ajouter(r.ctx, r.e, c, { platId: vin, quantite: 2 });
    await f.commandes.envoyer(r.ctx, r.e, c);
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 1000, pourboire: 200 });
    const { contenu, imprimantes } = await f.materiel.imprimerTicket(r.ctx, r.e, c);
    expect(imprimantes).toBe(0);
    const lignes = contenu.split("\n");
    expect(Math.max(...lignes.map((l) => l.length))).toBeLessThanOrEqual(42);
    expect(lignes.map((l) => l.trim())).toEqual(expect.arrayContaining(["LE COMPTOIR DES HALLES", "Rue du Marché aux Herbes 14", "1000 Bruxelles", "N° d'entreprise BE 0123.456.789"]));
    const ligne = (debut: string) => lignes.find((l) => l.startsWith(debut))!.replace(/ +/g, " ");
    expect(ligne("TOTAL")).toBe("TOTAL 30,00 €");
    expect(ligne("TVA 12 %")).toBe("TVA 12 % sur 15,18 € 1,82 €");
    expect(ligne("TVA 21 %")).toBe("TVA 21 % sur 10,74 € 2,26 €");
    expect(ligne("Reste à payer")).toBe("Reste à payer 20,00 €");
    expect(ligne("Pourboire")).toBe("Pourboire pour l'équipe 2,00 €");
  });
});

describe("import", () => {
  const CARTE = `ENTRÉES
Burrata, tomates anciennes ........ 14,00 €
Œuf parfait - crème de cèpes 12.5
Tartare de daurade 15
Entrées froides, à partager
PLATS
Risotto aux cèpes 18,00
Blanquette de veau
Menu du midi 22 €
Risotto aux cèpes 19,00`;
  it("lit un texte collé : catégories, prix, descriptions, et signale ce qui est incertain", () => {
    const lu = analyser(CARTE);
    expect(lu.map((l) => [l.categorie, l.nom, l.prix, l.lecture, l.raison])).toEqual([
      ["ENTRÉES", "Burrata", 1400, "lu", null], ["ENTRÉES", "Œuf parfait", 1250, "lu", null], ["ENTRÉES", "Tartare de daurade", 1500, "lu", null],
      ["PLATS", "Risotto aux cèpes", 1800, "a-verifier", "Ce plat apparaît deux fois."], ["PLATS", "Blanquette de veau", null, "a-verifier", "Prix manquant."],
      ["PLATS", "Menu du midi", 2200, "a-verifier", "Est-ce un plat ou un menu ?"], ["PLATS", "Risotto aux cèpes", 1900, "a-verifier", "Ce plat apparaît deux fois."],
    ]);
    expect(lu[0]!.description).toBe("tomates anciennes");
    expect(lu[1]!.description).toBe("crème de cèpes");
    expect(lu[2]!.description).toBe("Entrées froides, à partager");
  });
  it("lit un tableur avec ses en-têtes, dans n'importe quel ordre", () => {
    const lu = analyser("Catégorie;Nom;Prix;Description\nDesserts;Tarte au citron;8,00;Meringue italienne\nDesserts;Café gourmand;abc;");
    expect(lu).toEqual([
      { nom: "Tarte au citron", prix: 800, categorie: "Desserts", description: "Meringue italienne", lecture: "lu", raison: null },
      { nom: "Café gourmand", prix: null, categorie: "Desserts", description: "", lecture: "a-verifier", raison: "Prix illisible." },
    ]);
  });
  it("n'ajoute que ce que le gérant a vérifié, hors vente, et dit ce qu'il reste à compléter", async () => {
    const r = await restaurant();
    const lu = analyser(CARTE).filter((l) => l.prix !== null).map((l) => ({ nom: l.nom, prix: l.prix!, categorie: l.categorie, description: l.description }));
    expect(await f.import.importer(r.ctx, r.e, lu.slice(0, 4))).toEqual({ plats: 4, categories: 2, aCompleter: { sansIngredients: 4, sansPhoto: 4, horsVente: 4 } });
    const carte = await f.carte.carte(r.ctx, r.e);
    expect(carte.map((p) => [p.nom, p.etat, p.prix.surPlace])).toEqual([["Burrata", "masque", 1400], ["Œuf parfait", "masque", 1250], ["Tartare de daurade", "masque", 1500], ["Risotto aux cèpes", "masque", 1800]]);
    expect(await f.carte.carteDesClients(r.compteId, r.e)).toEqual([]); // rien n'est en vente avant relecture
    expect((await f.import.importer(r.ctx, r.e, [{ nom: "Tiramisu", prix: 800, categorie: "entrées" }])).categories).toBe(0); // la catégorie existe déjà
    expect((await refus(f.import.importer(r.ctx, r.e, [{ nom: " ", prix: 100 }]))).code).toBe("ligne-invalide");
    expect((await refus(f.import.importer(r.ctx, r.e, []))).code).toBe("import-vide");
  });
});
