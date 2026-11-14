/**
 * Les comptes comptables des écritures de vente (A37-F5). Aucune base de données ici.
 * Les valeurs par défaut sont prudentes : un seul compte de ventes, un seul compte de TVA, les encaissements autres qu'en espèces « à affecter ».
 * Ce ne sont que des propositions : elles sont À VALIDER PAR VOTRE COMPTABLE, qui choisit ses comptes (règle A37-R1).
 */
export interface Compte { numero: string; libelle: string }
export const MENTION = "Comptes proposés par défaut, à valider par votre comptable.";

const FR = { vente: { numero: "707000", libelle: "Ventes de marchandises" }, tva: { numero: "445710", libelle: "TVA collectée" }, especes: { numero: "530000", libelle: "Caisse" },
  autres: { numero: "580000", libelle: "Encaissements à affecter" }, pourboire: { numero: "467000", libelle: "Pourboires à reverser" }, attente: { numero: "471000", libelle: "Additions non encaissées" } };
const BE = { vente: { numero: "700000", libelle: "Ventes" }, tva: { numero: "451000", libelle: "TVA à payer" }, especes: { numero: "570000", libelle: "Caisse" },
  autres: { numero: "580000", libelle: "Encaissements à affecter" }, pourboire: { numero: "489000", libelle: "Pourboires à reverser" }, attente: { numero: "499000", libelle: "Additions non encaissées" } };
/** Plan français pour la France et pour tout pays sans plan propre ; plan belge pour la Belgique. */
const planDe = (pays: string) => (pays === "BE" ? BE : FR);

/** Ce que le restaurant a changé : clé → compte. */
export type Surcharges = ReadonlyMap<string, Compte>;
const CLE = /^(vente(:[^:]+(:\d+)?)?|tva(:\d+)?|paiement(:[^:]+)?|pourboire|attente)$/;
export const cleValide = (cle: string): boolean => CLE.test(cle);
const propre = (x: string) => x.replace(/:/g, "-");
export const cleVente = (categorie: string, taux: number) => `vente:${propre(categorie)}:${taux}`;

export interface LesComptes { vente(categorie: string, taux: number): Compte; tva(taux: number): Compte; paiement(moyen: string): Compte; pourboire: Compte; attente: Compte }

/** Les comptes d'un établissement : ce que le restaurant a réglé, sinon la valeur par défaut. Du plus précis au plus général. */
export function lesComptes(pays: string, s: Surcharges = new Map()): LesComptes {
  const p = planDe(pays), premier = (cles: string[], defaut: Compte) => { for (const c of cles) { const x = s.get(c); if (x) return x; } return defaut; };
  return {
    vente: (categorie, taux) => premier([cleVente(categorie, taux), `vente:${propre(categorie)}`, "vente"], p.vente),
    tva: (taux) => premier([`tva:${taux}`, "tva"], p.tva),
    paiement: (moyen) => premier([`paiement:${propre(moyen)}`, "paiement"], moyen === "especes" ? p.especes : p.autres),
    pourboire: premier(["pourboire"], p.pourboire), attente: premier(["attente"], p.attente),
  };
}
/** Les comptes proposés par défaut, pour les montrer au gérant avant qu'il les règle. */
export function comptesParDefaut(pays: string): { cle: string; numero: string; libelle: string }[] {
  const p = planDe(pays);
  return [{ cle: "vente", ...p.vente }, { cle: "tva", ...p.tva }, { cle: "paiement:especes", ...p.especes }, { cle: "paiement", ...p.autres }, { cle: "pourboire", ...p.pourboire }, { cle: "attente", ...p.attente }];
}
