/**
 * Le journal des ventes (A37) : le calcul, sans base de données.
 * Ici on ne recalcule rien : les lignes viennent de detaillerAddition (gestion/chiffres.calcul.ts), celle-là même qui fait les Chiffres,
 * et chaque construction est vérifiée contre les Chiffres du restaurant : un montant est le même partout.
 * Les écritures sont équilibrées par construction : ventes hors taxes + TVA = encaissements + ce qui reste à encaisser.
 */
import { ecrireTaux } from "@feedy/core";
import { type Chiffres, type CommandeLue, detaillerAddition, type Montant, type Reperes, SANS_CATEGORIE } from "../gestion/chiffres.calcul.js";
import { ajouterJours, type Periode } from "../gestion/periode.js";
import type { Compte, LesComptes } from "./comptes.js";

export interface LigneVente extends Montant { jour: string; categorie: string; taux: number; compte: Compte; compteTva: Compte }
export interface LignePaiement { jour: string; moyen: string; nombre: number; montant: number; compte: Compte }
/** Un pourboire n'est pas une vente : il est à part, dû à l'équipe. */
export interface LignePourboire { jour: string; moyen: string; montant: number; compte: Compte; contrepartie: Compte }
/** Ce qui est vendu mais pas encaissé (positif), ou encaissé en trop (négatif). */
export interface LigneAttente { jour: string; montant: number; compte: Compte }
/** Un acompte de réservation, suivi à part des ventes (A37-F7). */
export interface Acompte { jour: string; nom: string; montant: number; etat: "reglee" | "gardee" | "rendue" }
export interface Journal {
  periode: Periode; monnaie: string; pays: string;
  ventes: LigneVente[]; paiements: LignePaiement[]; pourboires: LignePourboire[]; attentes: LigneAttente[]; acomptes: Acompte[];
}
export const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;

const somme = (l: number[]) => l.reduce((a, x) => a + x, 0);
const ranger = <T extends { jour: string }>(l: T[], cle: (x: T) => string) => l.sort((a, b) => a.jour.localeCompare(b.jour) || cle(a).localeCompare(cle(b)));

/** Le journal d'une période, à partir des commandes chargées et des Chiffres de cette période. Refuse de rendre un journal qui contredit les Chiffres. */
export function construire(commandes: CommandeLue[], chiffres: Chiffres, o: { periode: Periode; reperes: Reperes; pays: string; monnaie: string; comptes: LesComptes; acomptes?: Acompte[] }): Journal {
  const ventes = new Map<string, LigneVente>(), paiements = new Map<string, LignePaiement>(), pourboires = new Map<string, LignePourboire>(), attentes = new Map<string, LigneAttente>();
  for (const c of commandes) {
    const a = detaillerAddition(c, o.reperes), jour = a.moment.date;
    for (const { ligne, ttc, tva, ht } of a.lignes) {
      const categorie = ligne.categorie ?? SANS_CATEGORIE, cle = `${jour}|${categorie}|${ligne.tauxTva}`;
      const v = ventes.get(cle) ?? { jour, categorie, taux: ligne.tauxTva, ttc: 0, tva: 0, ht: 0, compte: o.comptes.vente(categorie, ligne.tauxTva), compteTva: o.comptes.tva(ligne.tauxTva) };
      v.ttc += ttc; v.tva += tva; v.ht += ht; ventes.set(cle, v);
    }
    let encaisse = 0;
    for (const p of c.paiements.filter((x) => x.statut === "reussi")) {
      const cle = `${jour}|${p.moyen}`, compte = o.comptes.paiement(p.moyen);
      const x = paiements.get(cle) ?? { jour, moyen: p.moyen, nombre: 0, montant: 0, compte };
      x.nombre++; x.montant += p.montant; paiements.set(cle, x); encaisse += p.montant;
      if (p.pourboire) { const t = pourboires.get(cle) ?? { jour, moyen: p.moyen, montant: 0, compte, contrepartie: o.comptes.pourboire }; t.montant += p.pourboire; pourboires.set(cle, t); }
    }
    if (a.ttc !== encaisse) { const x = attentes.get(jour) ?? { jour, montant: 0, compte: o.comptes.attente }; x.montant += a.ttc - encaisse; attentes.set(jour, x); }
  }
  const j: Journal = {
    periode: o.periode, monnaie: o.monnaie, pays: o.pays,
    ventes: ranger([...ventes.values()].filter((v) => v.ttc || v.ht || v.tva), (v) => `${v.categorie}|${String(v.taux).padStart(5, "0")}`),
    paiements: ranger([...paiements.values()], (p) => p.moyen), pourboires: ranger([...pourboires.values()], (p) => p.moyen),
    attentes: ranger([...attentes.values()].filter((x) => x.montant), () => ""), acomptes: ranger([...(o.acomptes ?? [])], (x) => x.nom),
  };
  verifier(j, chiffres);
  return j;
}

/** Les totaux du journal, par jour, par taux et par moyen de paiement, et le rapprochement des encaissements avec les ventes (A37-F3). */
export function totaux(j: Journal) {
  const jours = new Map<string, { jour: string; ttc: number; tva: number; ht: number; encaisse: number; resteAEncaisser: number; pourboires: number }>();
  const jour = (d: string) => { let x = jours.get(d); if (!x) jours.set(d, x = { jour: d, ttc: 0, tva: 0, ht: 0, encaisse: 0, resteAEncaisser: 0, pourboires: 0 }); return x; };
  for (const v of j.ventes) { const x = jour(v.jour); x.ttc += v.ttc; x.tva += v.tva; x.ht += v.ht; }
  for (const p of j.paiements) jour(p.jour).encaisse += p.montant;
  for (const p of j.pourboires) jour(p.jour).pourboires += p.montant;
  for (const a of j.attentes) jour(a.jour).resteAEncaisser += a.montant;
  const parTaux = new Map<number, Montant>();
  for (const v of j.ventes) { const x = parTaux.get(v.taux) ?? { ttc: 0, tva: 0, ht: 0 }; x.ttc += v.ttc; x.tva += v.tva; x.ht += v.ht; parTaux.set(v.taux, x); }
  const parMoyen = new Map<string, { nombre: number; montant: number; pourboires: number }>();
  for (const p of j.paiements) { const x = parMoyen.get(p.moyen) ?? { nombre: 0, montant: 0, pourboires: 0 }; x.nombre += p.nombre; x.montant += p.montant; parMoyen.set(p.moyen, x); }
  for (const p of j.pourboires) { const x = parMoyen.get(p.moyen) ?? { nombre: 0, montant: 0, pourboires: 0 }; x.pourboires += p.montant; parMoyen.set(p.moyen, x); }
  const total = { ttc: somme(j.ventes.map((v) => v.ttc)), tva: somme(j.ventes.map((v) => v.tva)), ht: somme(j.ventes.map((v) => v.ht)) };
  const encaisse = somme(j.paiements.map((p) => p.montant)), reste = somme(j.attentes.map((a) => a.montant));
  return {
    total, parJour: [...jours.values()].sort((a, b) => a.jour.localeCompare(b.jour)),
    parTaux: [...parTaux.entries()].sort((a, b) => a[0] - b[0]).map(([taux, m]) => ({ taux, ...m })),
    parMoyen: [...parMoyen.entries()].map(([moyen, m]) => ({ moyen, ...m })).sort((a, b) => b.montant - a.montant || a.moyen.localeCompare(b.moyen)),
    pourboires: somme(j.pourboires.map((p) => p.montant)),
    acomptes: (["reglee", "gardee", "rendue"] as const).map((etat) => ({ etat, nombre: j.acomptes.filter((a) => a.etat === etat).length, montant: somme(j.acomptes.filter((a) => a.etat === etat).map((a) => a.montant)) })),
    /** Ventes = encaissé + reste à encaisser. L'écart est toujours nul : le journal le prouve. */
    rapprochement: { ventes: total.ttc, encaisse, resteAEncaisser: reste, ecart: total.ttc - encaisse - reste },
  };
}

/** Le journal doit retomber, au centime, sur les Chiffres du restaurant. Sinon on s'arrête : mieux vaut pas d'export qu'un export faux. */
function verifier(j: Journal, c: Chiffres): void {
  const t = totaux(j), pb = (nom: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`Le journal des ventes ne retombe pas sur les Chiffres (${nom}).`); };
  const sansVide = (l: { jour: string; ttc: number; tva: number; ht: number }[]) => l.filter((x) => x.ttc || x.tva || x.ht).map(({ jour, ttc, tva, ht }) => ({ jour, ttc, tva, ht }));
  pb("jours", sansVide(t.parJour), sansVide(c.parJour));
  pb("taux", t.parTaux.map(({ taux, ttc, tva, ht }) => ({ taux, ttc, tva, ht })).filter((x) => x.ttc || x.tva || x.ht), c.parTaux.map(({ taux, ttc, tva, ht }) => ({ taux, ttc, tva, ht })).filter((x) => x.ttc || x.tva || x.ht));
  pb("moyens", t.parMoyen.map((m) => ({ moyen: m.moyen, nombre: m.nombre, montant: m.montant, pourboires: m.pourboires })).sort((a, b) => a.moyen.localeCompare(b.moyen)),
    c.parMoyen.map((m) => ({ moyen: m.moyen, nombre: m.nombre, montant: m.montant, pourboires: m.pourboires })).sort((a, b) => a.moyen.localeCompare(b.moyen)));
  pb("pourboires", t.pourboires, c.resume.pourboires);
}

// ---------- Les mois : clôture et assemblage

/** « 2026-11 » devient du 2026-11-01 au 2026-11-30. */
export function periodeDuMois(mois: string): Periode {
  const [a, m] = mois.split("-").map(Number) as [number, number], du = `${mois}-01`, suivant = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
  return { du, au: ajouterJours(suivant, -1) };
}
/** Les mois, du premier au dernier, que touche une période. */
export function moisDe(p: Periode): string[] {
  const l: string[] = [];
  for (let m = p.du.slice(0, 7); m <= p.au.slice(0, 7); m = m.slice(5) === "12" ? `${Number(m.slice(0, 4)) + 1}-01` : `${m.slice(0, 5)}${String(Number(m.slice(5)) + 1).padStart(2, "0")}`) l.push(m);
  return l;
}
/** Garde les lignes d'une période, et seulement celles-là. */
export function restreindre(j: Journal, p: Periode, garde = (_jour: string) => true): Journal {
  const dedans = (x: { jour: string }) => x.jour >= p.du && x.jour <= p.au && garde(x.jour);
  return { ...j, periode: p, ventes: j.ventes.filter(dedans), paiements: j.paiements.filter(dedans), pourboires: j.pourboires.filter(dedans), attentes: j.attentes.filter(dedans), acomptes: j.acomptes.filter(dedans) };
}
/** Le journal vivant (sans les mois clôturés) complété par les mois figés : un mois clôturé n'est jamais recalculé (règle A37-R2). */
export function assembler(vivant: Journal, figes: Journal[], p: Periode): Journal {
  const clos = new Set(figes.map((f) => f.periode.du.slice(0, 7)));
  const parts = [restreindre(vivant, p, (jour) => !clos.has(jour.slice(0, 7))), ...figes.map((f) => restreindre(f, p))];
  return {
    periode: p, monnaie: vivant.monnaie, pays: vivant.pays,
    ventes: ranger(parts.flatMap((x) => x.ventes), (v) => `${v.categorie}|${String(v.taux).padStart(5, "0")}`), paiements: ranger(parts.flatMap((x) => x.paiements), (x) => x.moyen),
    pourboires: ranger(parts.flatMap((x) => x.pourboires), (x) => x.moyen), attentes: ranger(parts.flatMap((x) => x.attentes), () => ""), acomptes: ranger(parts.flatMap((x) => x.acomptes), (x) => x.nom),
  };
}

// ---------- Les écritures
export interface LigneEcriture { compte: Compte; libelle: string; debit: number; credit: number }
export interface Ecriture { jour: string; journal: "VE" | "OD"; piece: string; libelle: string; lignes: LigneEcriture[] }
export const JOURNAUX = { VE: "Journal des ventes", OD: "Opérations diverses" } as const;

/** Une ligne d'écriture ; un montant négatif passe de l'autre côté. Un montant nul n'écrit rien. */
function ligne(l: LigneEcriture[], compte: Compte, libelle: string, cote: "debit" | "credit", montant: number) {
  if (!montant) return;
  const c = montant < 0 ? (cote === "debit" ? "credit" : "debit") : cote;
  l.push({ compte, libelle, debit: c === "debit" ? Math.abs(montant) : 0, credit: c === "credit" ? Math.abs(montant) : 0 });
}
/**
 * Pour chaque jour : une écriture de ventes (ventes hors taxes et TVA au crédit, encaissements par moyen de paiement et reste à encaisser au débit),
 * et une écriture à part pour les pourboires, qui ne sont pas des ventes. Chaque écriture est équilibrée, sinon on s'arrête.
 */
export function ecritures(j: Journal): Ecriture[] {
  const jours = [...new Set([...j.ventes, ...j.paiements, ...j.attentes, ...j.pourboires].map((x) => x.jour))].sort(), sortie: Ecriture[] = [];
  for (const jour of jours) {
    const ventes: LigneEcriture[] = [], tva = new Map<string, { compte: Compte; taux: number; montant: number }>();
    for (const v of j.ventes.filter((x) => x.jour === jour)) {
      ligne(ventes, v.compte, `Ventes ${v.categorie}, TVA ${ecrireTaux(v.taux)}`, "credit", v.ht);
      const t = tva.get(`${v.compteTva.numero}|${v.taux}`) ?? { compte: v.compteTva, taux: v.taux, montant: 0 };
      t.montant += v.tva; tva.set(`${v.compteTva.numero}|${v.taux}`, t);
    }
    for (const t of [...tva.values()].sort((a, b) => a.taux - b.taux)) ligne(ventes, t.compte, `TVA collectée ${ecrireTaux(t.taux)}`, "credit", t.montant);
    for (const p of j.paiements.filter((x) => x.jour === jour)) ligne(ventes, p.compte, `Encaissements ${p.moyen}`, "debit", p.montant);
    for (const a of j.attentes.filter((x) => x.jour === jour)) ligne(ventes, a.compte, a.montant > 0 ? "Additions non encaissées" : "Encaissé en trop", "debit", a.montant);
    if (ventes.length) sortie.push(equilibree({ jour, journal: "VE", piece: `VE-${jour}`, libelle: `Ventes du ${jour}`, lignes: ventes }));
    const pourboires: LigneEcriture[] = [];
    for (const p of j.pourboires.filter((x) => x.jour === jour)) { ligne(pourboires, p.compte, `Pourboires encaissés ${p.moyen}`, "debit", p.montant); ligne(pourboires, p.contrepartie, `Pourboires ${p.moyen}, à reverser`, "credit", p.montant); }
    if (pourboires.length) sortie.push(equilibree({ jour, journal: "OD", piece: `OD-${jour}`, libelle: `Pourboires du ${jour}`, lignes: pourboires }));
  }
  return sortie;
}
function equilibree(e: Ecriture): Ecriture {
  if (somme(e.lignes.map((x) => x.debit)) !== somme(e.lignes.map((x) => x.credit))) throw new Error(`L'écriture ${e.piece} n'est pas équilibrée.`);
  return e;
}

// ---------- Les fichiers
const montant = (c: number) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}`;
const sansTab = (t: string) => t.replace(/[\t\r\n]+/g, " ").trim();
const dateFec = (jour: string) => jour.replaceAll("-", "");
/** Les 18 colonnes de la norme du fichier des écritures comptables (FEC), dans l'ordre de l'article A47 A-1 du livre des procédures fiscales. */
export const COLONNES_FEC = ["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate",
  "EcritureLib", "Debit", "Credit", "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise"] as const;
/**
 * Le FEC : texte, une ligne par ligne d'écriture, colonnes séparées par des tabulations, dates AAAAMMJJ, montants à virgule décimale.
 * Il ne contient que les ventes et les pourboires. VALIDATION : ce fichier doit être vérifié avec l'outil de contrôle de l'administration fiscale
 * (« Test Compta Demat ») avant tout usage ; Feedy n'est pas un logiciel de comptabilité. ValidDate est la date de clôture du mois, vide tant qu'il n'est pas clôturé.
 */
export function enFec(es: Ecriture[], validation: (jour: string) => string | null): string {
  const lignes: string[][] = [[...COLONNES_FEC]];
  es.forEach((e, i) => {
    for (const l of e.lignes)
      lignes.push([e.journal, JOURNAUX[e.journal], String(i + 1), dateFec(e.jour), l.compte.numero, sansTab(l.compte.libelle), "", "", e.piece, dateFec(e.jour), sansTab(l.libelle),
        montant(l.debit), montant(l.credit), "", "", validation(e.jour) ?? "", "", ""]);
  });
  return `${lignes.map((l) => l.join("\t")).join("\r\n")}\r\n`;
}
