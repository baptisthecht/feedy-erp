/** Les calculs de la vente hors de la table, sans base de données. */
import { describe, expect, it } from "vitest";
import { calculerPasse, colonnes, concerneLesCommandes, creneaux, etapeDe, lireReglages, messageEtape, REGLAGES_PAR_DEFAUT, verifierReglages, zonePour } from "../src/apps/vente/vue.js";

const horaires = { "6": [["12:00", "14:00"], ["19:00", "22:00"]] as [string, string][], "7": [["12:00", "14:00"]] as [string, string][] };
const samedi = { date: "2026-11-14", jour: 6, heure: "12:07" }; // le 14 novembre 2026 est un samedi
const r = { ...REGLAGES_PAR_DEFAUT, livraison: true, zones: [{ nom: "Centre", codesPostaux: ["1000", "1050"], frais: 300 }, { nom: "Loin", codesPostaux: ["1180"], frais: 600, minimum: 3000 }] };

describe("les créneaux de la commande en ligne (A12-F2, F8, F9, R4)", () => {
  it("suivent les horaires de l'établissement et laissent à la cuisine son délai de préparation", () => {
    const c = creneaux({ horaires, maintenant: samedi, reglages: { ...r, joursAvance: 0 }, mode: "retrait" });
    // 12:07 + 20 minutes = 12:27, arrondi au créneau suivant ; le soir, la cuisine s'y met à 19:00
    expect(c.map((x) => x.heure)).toEqual(["12:30", "12:45", "13:00", "13:15", "13:30", "13:45", "14:00", "19:30", "19:45", "20:00", "20:15", "20:30", "20:45", "21:00", "21:15", "21:30", "21:45", "22:00"]);
    expect(c.every((x) => x.date === "2026-11-14" && !x.complet)).toBe(true);
  });
  it("en livraison, le temps de trajet s'ajoute", () => {
    expect(creneaux({ horaires, maintenant: samedi, reglages: { ...r, joursAvance: 0 }, mode: "livraison" })[0]).toMatchObject({ heure: "12:45" });
  });
  it("commander pour plus tard : jusqu'au nombre de jours réglé, sans les jours fermés ni les fermetures", () => {
    const dates = (x: object) => [...new Set(creneaux({ horaires, maintenant: samedi, reglages: { ...r, joursAvance: 2 }, mode: "retrait", ...x }).map((c) => c.date))];
    expect(dates({})).toEqual(["2026-11-14", "2026-11-15"]); // lundi : pas d'horaires, donc fermé
    expect(dates({ fermetures: [{ du: "2026-11-15", au: "2026-11-20" }] })).toEqual(["2026-11-14"]);
    expect(creneaux({ horaires, maintenant: samedi, reglages: { ...r, joursAvance: 1 }, mode: "retrait" }).find((c) => c.date === "2026-11-15")).toMatchObject({ heure: "12:30" });
  });
  it("un créneau qui a atteint sa limite est complet", () => {
    const c = creneaux({ horaires, maintenant: samedi, reglages: { ...r, joursAvance: 0, parCreneau: 2 }, mode: "retrait", prises: { "2026-11-14 12:30": 2, "2026-11-14 12:45": 1 } });
    expect(c.slice(0, 2)).toEqual([{ date: "2026-11-14", heure: "12:30", complet: true }, { date: "2026-11-14", heure: "12:45", complet: false }]);
  });
  it("aucun créneau sans horaires saisis, après le dernier service, ou pour un mode que le restaurant ne propose pas", () => {
    expect(creneaux({ maintenant: samedi, reglages: r, mode: "retrait" })).toEqual([]);
    expect(creneaux({ horaires, maintenant: { ...samedi, heure: "21:50" }, reglages: { ...r, joursAvance: 0 }, mode: "retrait" })).toEqual([]);
    expect(creneaux({ horaires, maintenant: samedi, reglages: { ...r, livraison: false }, mode: "livraison" })).toEqual([]);
  });
});

describe("les réglages et les zones de livraison (A12-F3, F10)", () => {
  it("trouve la zone d'un code postal, quelle que soit la façon de l'écrire", () => {
    expect(zonePour(r, "1050")?.frais).toBe(300);
    expect(zonePour(r, " 1180 ")).toMatchObject({ nom: "Loin", minimum: 3000 });
    expect(zonePour(r, "4000")).toBeUndefined();
  });
  it("dit ce qui ne va pas dans des réglages, et quoi faire", () => {
    expect(verifierReglages(lireReglages({}))).toBeNull();
    expect(verifierReglages(r)).toBeNull();
    expect(verifierReglages({ ...r, zones: [] })).toBe("Pour proposer la livraison, ajoutez au moins une zone avec ses codes postaux et ses frais.");
    expect(verifierReglages({ ...r, retrait: false, livraison: false })).toContain("mettez-les en pause");
    expect(verifierReglages({ ...r, zones: [...r.zones, { nom: "Bis", codesPostaux: ["1000"], frais: 0 }] })).toContain("dans deux zones");
    expect(verifierReglages({ ...r, delaiPreparation: -5 })).toContain("délai de préparation");
    expect(verifierReglages({ ...r, parCreneau: 0 })).toContain("par créneau");
  });
});

describe("les étapes que voit le client (A12-F5)", () => {
  const c = { canal: "emporter", payeeLe: new Date(), accepteeLe: new Date(), refuseeLe: null, remiseLe: null, fermeeLe: null };
  const l = (...etats: string[]) => etats.map((etat) => ({ etat }));
  it("à payer, en attente, acceptée, en préparation, prête, retirée ou partie, refusée", () => {
    expect(etapeDe({ ...c, payeeLe: null, accepteeLe: null }, l("a-envoyer"))).toBe("a-payer");
    expect(etapeDe({ ...c, payeeLe: null, accepteeLe: null, fermeeLe: new Date() }, l("a-envoyer"))).toBe("expiree");
    expect(etapeDe({ ...c, accepteeLe: null }, l("a-envoyer"))).toBe("en-attente");
    expect(etapeDe(c, l("a-envoyer"))).toBe("acceptee");
    expect(etapeDe(c, l("envoyee", "envoyee"))).toBe("acceptee");
    expect(etapeDe(c, l("envoyee", "en-preparation"))).toBe("en-preparation");
    expect(etapeDe(c, l("envoyee", "prete"))).toBe("en-preparation");
    expect(etapeDe(c, l("prete", "prete", "annulee"))).toBe("prete");
    expect(etapeDe({ ...c, remiseLe: new Date() }, l("servie"))).toBe("retiree");
    expect(etapeDe({ ...c, canal: "livraison", remiseLe: new Date() }, l("servie"))).toBe("partie");
    expect(etapeDe({ ...c, refuseeLe: new Date() }, l("a-envoyer"))).toBe("refusee");
  });
  it("les messages vouvoient, disent quoi faire, et ne portent ni point d'exclamation ni le nom de Feedy", () => {
    const p = { restaurant: "Le Comptoir des Halles", numero: 12, prenom: "Camille", mode: "retrait" as const, lien: "https://exemple.be/suivi/abc", quand: "aujourd'hui à 19:30", adresseRestaurant: "3 rue des Halles, 1000 Bruxelles", adresseLivraison: null, raison: "Plus de pain", rembourse: 2450 };
    const prete = messageEtape("prete", p)!;
    expect(prete.sujet).toBe("Votre commande n° 12 est prête, Le Comptoir des Halles");
    expect(prete.corps).toContain("Bonjour Camille,");
    expect(prete.corps).toContain("Vous pouvez venir la retirer : 3 rue des Halles, 1000 Bruxelles.");
    expect(messageEtape("acceptee", p)!.corps).toContain("Elle sera prête à retirer aujourd'hui à 19:30.");
    expect(messageEtape("refusee", p)!.corps).toContain("Votre paiement de 24,50 € vous est remboursé. Vous n'avez rien à faire.");
    expect(messageEtape("partie", { ...p, mode: "livraison", adresseLivraison: "8 rue du Midi, 1050" })!.corps).toContain("Elle arrive à cette adresse : 8 rue du Midi, 1050.");
    for (const e of ["recue", "acceptee", "en-preparation", "prete", "partie", "retiree", "refusee"] as const) expect(messageEtape(e, p)!.corps).not.toMatch(/!|Feedy/);
    expect(messageEtape("a-payer", p)).toBeNull();
  });
});

describe("l'écran « commande prête » (A17)", () => {
  const t = (m: number) => new Date(Date.UTC(2026, 10, 14, 12, m));
  const cs = [
    { id: "a", numero: 41, clientNom: "Camille Dupont", lignes: [{ etat: "prete", envoyeeLe: t(0), preteLe: t(10) }, { etat: "en-preparation", envoyeeLe: t(0), preteLe: null }] },
    { id: "b", numero: 42, clientNom: null, lignes: [{ etat: "prete", envoyeeLe: t(2), preteLe: t(8) }, { etat: "annulee", envoyeeLe: t(2), preteLe: null }] },
    { id: "c", numero: 43, clientNom: "Karim B.", lignes: [{ etat: "prete", envoyeeLe: t(3), preteLe: t(12) }] },
    { id: "d", numero: 44, clientNom: "Inès", lignes: [{ etat: "a-envoyer", envoyeeLe: null, preteLe: null }] },
    { id: "e", numero: 45, clientNom: "Léa", lignes: [{ etat: "servie", envoyeeLe: t(1), preteLe: t(2) }] },
    { id: "f", numero: 40, clientNom: "Tom", lignes: [{ etat: "envoyee", envoyeeLe: t(5), preteLe: null }] },
  ];
  it("deux colonnes : une commande n'est prête que lorsque tous ses plats le sont (A17-F4)", () => {
    const { enPreparation, pretes } = colonnes(cs, "numero");
    expect(enPreparation.map((x) => x.affiche)).toEqual(["41", "40"]); // dans l'ordre d'arrivée en cuisine
    expect(pretes.map((x) => x.affiche)).toEqual(["43", "42"]);        // la dernière appelée en premier
  });
  it("n'affiche qu'un numéro ou un prénom (A17-R1) ; sans prénom, le numéro", () => {
    const { enPreparation, pretes } = colonnes(cs, "prenom");
    expect([...enPreparation, ...pretes].map((x) => x.affiche)).toEqual(["Camille", "Tom", "Karim", "42"]);
    for (const x of [...enPreparation, ...pretes]) expect(Object.keys(x).sort()).toEqual(["affiche", "depuis", "id", "numero"]);
  });
  it("une commande pas encore en cuisine, ou déjà remise, n'y est pas (A17-F5)", () => {
    const { enPreparation, pretes } = colonnes(cs, "numero");
    expect([...enPreparation, ...pretes].map((x) => x.id).sort()).toEqual(["a", "b", "c", "f"]);
  });
  it("l'écran se réveille pour ce qui touche les commandes, pas pour le reste", () => {
    expect(["ecran-cuisine.plat.pret", "ecran-cuisine.bon.pret", "prise-de-commande.commande.envoyee", "commande-en-ligne.commande.remise", "ecran-commande-prete.commande.retiree"].every(concerneLesCommandes)).toBe(true);
    expect(["carte.plat.modifie", "addition.reglee", "commande-en-ligne.ouverture.changee"].some(concerneLesCommandes)).toBe(false);
  });
});

describe("l'écran du passe (A23)", () => {
  const t = (m: number) => new Date(Date.UTC(2026, 10, 14, 19, m));
  const commandes = [{ id: "t12", numero: 7, canal: "table", table: "12", client: null, allergies: "Arachides" }, { id: "t7", numero: 8, canal: "table", table: "7", client: null, allergies: null },
    { id: "emp", numero: 9, canal: "emporter", table: null, client: "Camille", allergies: null }];
  const l = (id: string, commandeId: string, envoi: number, nom: string, poste: string, etat: string, envoyee: number, prete?: number) => ({ id, commandeId, envoi, nom, quantite: 1, options: [], note: null, poste, etat, envoyeeLe: t(envoyee), preteLe: prete === undefined ? null : t(prete) });
  const lignes = [
    l("1", "t12", 1, "Tartare", "froid", "prete", 0, 6), l("2", "t12", 1, "Blanquette", "chaud", "en-preparation", 0), l("3", "t12", 1, "Curry", "chaud", "envoyee", 0),
    l("4", "t12", 2, "Tiramisu", "froid", "prete", 20, 24),
    l("5", "t7", 1, "Burrata", "froid", "prete", 5, 9), l("6", "t7", 1, "Vin", "bar", "prete", 5, 7), l("7", "t7", 1, "Soupe", "chaud", "servie", 5, 6), l("8", "t7", 1, "Pain", "froid", "annulee", 5),
    l("9", "emp", 1, "Burger", "chaud", "envoyee", 10),
  ];
  const passe = calculerPasse(commandes, lignes, t(30));
  it("une table n'est prête à partir que lorsque tous les plats du même envoi sont prêts (A23-R1)", () => {
    const d = (id: string, envoi: number) => passe.find((x) => x.commandeId === id && x.envoi === envoi)!;
    expect(d("t12", 1)).toMatchObject({ pret: false, rang: null, table: "12", allergies: "Arachides" });
    expect(d("t12", 2).pret).toBe(true);   // le dessert est un autre envoi : il n'attend pas les plats
    expect(d("t7", 1).pret).toBe(true);    // un plat servi ou annulé ne retient pas la table
    expect(d("emp", 1)).toMatchObject({ pret: false, canal: "emporter", client: "Camille", table: null });
  });
  it("montre ce qui est prêt et ce qui manque, tous postes confondus, avec le poste du plat manquant (A23-F1, F2, F5)", () => {
    const d = passe.find((x) => x.commandeId === "t12" && x.envoi === 1)!;
    expect(d.prets.map((x) => `${x.nom} (${x.poste})`)).toEqual(["Tartare (froid)"]);
    expect(d.manquants.map((x) => `${x.nom} (${x.poste}, ${x.etat})`)).toEqual(["Blanquette (chaud, en-preparation)", "Curry (chaud, envoyee)"]);
    expect(d.postesManquants).toEqual(["chaud"]);
    expect(d.minutes).toBe(30);
  });
  it("ordre de départ : ce qui est prêt d'abord, celui qui attend depuis le plus longtemps en tête, puis l'ordre d'arrivée (A23-F4)", () => {
    expect(passe.map((x) => `${x.table ?? x.client}/${x.envoi}:${x.rang}`)).toEqual(["7/1:1", "12/2:2", "12/1:null", "Camille/1:null"]);
  });
});
