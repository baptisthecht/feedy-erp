/**
 * Le calcul de la Caisse (A05) : rendu de monnaie, écart de tiroir, TVA d'un encaissement, rapports X et Z, chaîne des tickets, texte du ticket.
 * Aucune base de données ici.
 */
import { createHash } from "node:crypto";
import { ecrireMontant, ecrireTaux, repartir, tvaComprise } from "@feedy/core";
import { conflit, invalide } from "../../socle/erreurs.js";

export const MOYENS = ["carte", "especes", "titres-restaurant"] as const;
export type Moyen = (typeof MOYENS)[number];
export const LIBELLES: Record<string, string> = { carte: "Carte bancaire", especes: "Espèces", "titres-restaurant": "Titres-restaurant" };

/** Ce que la personne à la caisse demande : un moyen, la part de l'addition payée avec lui, un pourboire, et pour des espèces ce que le client remet. */
export interface PaiementDemande { moyen: string; montant: number; pourboire?: number; remis?: number }
/** Le même paiement, vérifié : « rendu » est la monnaie rendue (espèces seulement). */
export interface PaiementVerifie { moyen: Moyen; montant: number; pourboire: number; remis: number; rendu: number }
export interface LigneTicket { libelle: string; quantite: number; prixUnitaire: number; taux: number }
export interface LigneTva { taux: number; ttc: number; ht: number; tva: number }

const entier = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

/** La monnaie à rendre : ce que le client remet moins ce qu'il doit. Refuse un compte qui n'y est pas. */
export function renduMonnaie(du: number, remis: number): number {
  if (!entier(du) || du < 0 || !entier(remis) || remis < 0) throw invalide("montant-invalide", "Indiquez des montants en centimes, entiers et positifs.");
  if (remis < du) throw invalide("remis-insuffisant", `Le client remet ${ecrireMontant(remis)} pour ${ecrireMontant(du)} à payer : il manque ${ecrireMontant(du - remis)}.`, { manque: du - remis });
  return remis - du;
}

/**
 * Le plafond de titres-restaurant par ticket, selon le pays (règle A05-R5). Valeurs de travail À CONFIRMER avec la loi du pays :
 * un pays inconnu n'accepte aucun titre, plutôt que d'en accepter trop.
 */
export const PLAFOND_TITRES: Record<string, number> = { FR: 2500, BE: 800 };
export const plafondTitres = (pays: string): number => PLAFOND_TITRES[pays.toUpperCase()] ?? 0;

/**
 * Vérifie les paiements d'un encaissement et calcule le rendu. Règles : seuls les moyens acceptés ; les espèces rendent la monnaie ;
 * les titres-restaurant ne rendent pas la monnaie, ne paient pas de pourboire et restent sous le plafond du pays (A05-R5) ;
 * le total ne dépasse pas ce qu'il reste à payer.
 */
export function verifierPaiements(demandes: PaiementDemande[], o: { reste: number; acceptes: readonly string[]; plafondTitres: number }): PaiementVerifie[] {
  if (!demandes.length) throw invalide("paiement-manquant", "Indiquez au moins un moyen de paiement et un montant.");
  const sortie = demandes.map((d): PaiementVerifie => {
    if (!(MOYENS as readonly string[]).includes(d.moyen)) throw invalide("moyen-inconnu", `« ${d.moyen} » n'est pas un moyen de paiement connu. Choisissez carte, espèces ou titres-restaurant.`, { moyen: d.moyen });
    if (!o.acceptes.includes(d.moyen)) throw conflit("moyen-refuse", `${LIBELLES[d.moyen]} n'est pas accepté dans ce restaurant. Réglez les moyens de paiement dans les réglages de la caisse.`, { moyen: d.moyen });
    if (!entier(d.montant) || d.montant <= 0) throw invalide("montant-invalide", "Indiquez le montant payé avec chaque moyen.");
    const pourboire = d.pourboire ?? 0;
    if (!entier(pourboire) || pourboire < 0) throw invalide("pourboire-invalide", "Le pourboire doit être un montant positif.");
    const du = d.montant + pourboire;
    if (d.moyen === "especes") return { moyen: "especes", montant: d.montant, pourboire, remis: d.remis ?? du, rendu: renduMonnaie(du, d.remis ?? du) };
    if (d.remis !== undefined && d.remis !== du) throw invalide("remis-invalide", d.moyen === "titres-restaurant" ? "Les titres-restaurant ne rendent pas la monnaie : leur valeur est celle du montant payé." : "Un paiement par carte est du montant exact : pas de somme remise.");
    if (d.moyen === "titres-restaurant" && pourboire > 0) throw invalide("pourboire-titres", "Un pourboire ne se paie pas en titres-restaurant. Prenez un autre moyen pour le pourboire.");
    return { moyen: d.moyen as Moyen, montant: d.montant, pourboire, remis: du, rendu: 0 };
  });
  const montant = sortie.reduce((a, p) => a + p.montant, 0), titres = sortie.filter((p) => p.moyen === "titres-restaurant").reduce((a, p) => a + p.montant, 0);
  if (titres > 0) {
    if (titres > o.reste) throw conflit("titres-sans-monnaie", `Les titres-restaurant ne rendent pas la monnaie : ${ecrireMontant(titres)} de titres pour ${ecrireMontant(o.reste)} à payer.`, { reste: o.reste });
    if (titres > o.plafondTitres) throw conflit("titres-plafond", o.plafondTitres ? `Les titres-restaurant sont limités à ${ecrireMontant(o.plafondTitres)} par ticket dans ce pays.` : "Les titres-restaurant ne sont pas pris en charge dans ce pays.", { plafond: o.plafondTitres });
  }
  if (montant > o.reste) throw conflit("montant-trop-eleve", o.reste === 0 ? "Cette addition est déjà réglée." : `Ce montant dépasse ce qu'il reste à payer (${ecrireMontant(o.reste)}).`, { reste: o.reste });
  return sortie;
}

/** La TVA d'un encaissement : le montant est réparti sur les taux de l'addition au prorata de ce qu'ils pèsent, sans perdre un centime. Un montant négatif donne l'écriture inverse. */
export function tvaDuMontant(parTaux: { taux: number; ttc: number }[], montant: number): LigneTva[] {
  const signe = montant < 0 ? -1 : 1, parts = repartir(Math.abs(montant), parTaux.map((t) => t.ttc));
  return parTaux.flatMap((t, i) => (parts[i] ? [(() => { const ttc = signe * parts[i]!, tva = signe * tvaComprise(parts[i]!, t.taux); return { taux: t.taux, ttc, ht: ttc - tva, tva }; })()] : []));
}
export const inverserTva = (tva: LigneTva[]): LigneTva[] => tva.map((t) => ({ taux: t.taux, ttc: -t.ttc, ht: -t.ht, tva: -t.tva }));
export const inverserPaiements = (ps: PaiementVerifie[]): PaiementVerifie[] => ps.map((p) => ({ moyen: p.moyen, montant: -p.montant, pourboire: -p.pourboire, remis: -(p.montant + p.pourboire), rendu: 0 }));

/** Ce que le tiroir doit contenir : le fond, les espèces encaissées (pourboires compris, rendu déjà retiré), moins les espèces sorties, plus les apports, moins les retraits. */
export function especesAttendues(o: { fond: number; tickets: { paiements: PaiementVerifie[] }[]; mouvements: { sorte: "apport" | "retrait"; montant: number }[] }): number {
  const ventes = o.tickets.flatMap((t) => t.paiements).filter((p) => p.moyen === "especes").reduce((a, p) => a + p.montant + p.pourboire, 0);
  return o.fond + ventes + o.mouvements.reduce((a, m) => a + (m.sorte === "apport" ? m.montant : -m.montant), 0);
}
/** L'écart de caisse : compté moins attendu. Positif : trop d'espèces ; négatif : il en manque. */
export function ecartDeCaisse(attendu: number, compte: number): { attendu: number; compte: number; ecart: number; message: string } {
  if (!entier(compte) || compte < 0) throw invalide("compte-invalide", "Indiquez le montant compté dans le tiroir, en centimes.");
  const ecart = compte - attendu;
  return { attendu, compte, ecart, message: ecart === 0 ? "Le tiroir est juste." : ecart > 0 ? `Il y a ${ecrireMontant(ecart)} de trop dans le tiroir.` : `Il manque ${ecrireMontant(-ecart)} dans le tiroir.` };
}

export interface TicketPourRapport { numero: number; sorte: "vente" | "annulation" | "remboursement"; total: number; pourboire: number; tva: LigneTva[]; paiements: PaiementVerifie[] }
export interface Rapport {
  premier: number | null; dernier: number | null; tickets: number;
  ventes: { nombre: number; total: number }; annulations: { nombre: number; total: number }; remboursements: { nombre: number; total: number };
  /** Total net : ventes moins annulations et remboursements. */
  total: number; pourboires: number;
  parMoyen: { moyen: string; encaisse: number; pourboires: number; nombre: number }[];
  parTaux: LigneTva[];
  mouvements: { apports: number; retraits: number };
  /** Les espèces que le tiroir doit contenir en plus du fond de caisse. */
  especes: number;
  duplicatas: number;
}
/** Un rapport (X ou Z) : totaux par moyen de paiement et par taux de TVA, ventes, annulations, remboursements, duplicatas. */
export function rapport(tickets: TicketPourRapport[], mouvements: { sorte: "apport" | "retrait"; montant: number }[] = [], duplicatas = 0): Rapport {
  const somme = (sorte: string) => { const l = tickets.filter((t) => t.sorte === sorte); return { nombre: l.length, total: l.reduce((a, t) => a + t.total, 0) }; };
  const moyens = new Map<string, { encaisse: number; pourboires: number; nombre: number }>(), taux = new Map<number, LigneTva>();
  for (const t of tickets) {
    for (const p of t.paiements) { const m = moyens.get(p.moyen) ?? { encaisse: 0, pourboires: 0, nombre: 0 }; m.encaisse += p.montant; m.pourboires += p.pourboire; m.nombre += 1; moyens.set(p.moyen, m); }
    for (const l of t.tva) { const x = taux.get(l.taux) ?? { taux: l.taux, ttc: 0, ht: 0, tva: 0 }; x.ttc += l.ttc; x.ht += l.ht; x.tva += l.tva; taux.set(l.taux, x); }
  }
  const apports = mouvements.filter((m) => m.sorte === "apport").reduce((a, m) => a + m.montant, 0), retraits = mouvements.filter((m) => m.sorte === "retrait").reduce((a, m) => a + m.montant, 0);
  const parMoyen = [...moyens.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([moyen, m]) => ({ moyen, ...m }));
  const especesVendues = parMoyen.find((m) => m.moyen === "especes");
  const numeros = tickets.map((t) => t.numero);
  return { premier: numeros.length ? Math.min(...numeros) : null, dernier: numeros.length ? Math.max(...numeros) : null, tickets: tickets.length,
    ventes: somme("vente"), annulations: somme("annulation"), remboursements: somme("remboursement"), total: tickets.reduce((a, t) => a + t.total, 0), pourboires: tickets.reduce((a, t) => a + t.pourboire, 0),
    parMoyen, parTaux: [...taux.values()].sort((a, b) => a.taux - b.taux), mouvements: { apports, retraits },
    especes: (especesVendues ? especesVendues.encaisse + especesVendues.pourboires : 0) + apports - retraits, duplicatas };
}

/** La durée légale d'archivage des tickets, en années (règle A05-R1). Valeurs de travail À CONFIRMER ; un pays inconnu garde dix ans. */
export const DUREE_CONSERVATION: Record<string, number> = { FR: 6, BE: 7 };
export function conserverJusqua(emisLe: Date, pays: string): string {
  const d = new Date(emisLe); d.setUTCFullYear(d.getUTCFullYear() + (DUREE_CONSERVATION[pays.toUpperCase()] ?? 10));
  return d.toISOString().slice(0, 10);
}

/** Un JSON toujours écrit dans le même ordre : la base range les clés d'un jsonb à sa façon, l'empreinte ne doit pas en dépendre. */
const canonique = (v: unknown): string => Array.isArray(v) ? `[${v.map(canonique).join(",")}]` : v && typeof v === "object" && !(v instanceof Date)
  ? `{${Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonique(x)}`).join(",")}}` : JSON.stringify(v);
/** L'empreinte d'un ticket : elle reprend celle du ticket d'avant. Changer un ticket après coup, ou en retirer un, casse la chaîne. */
export function empreinteTicket(precedente: string, t: { numero: number; sorte: string; total: number; pourboire: number; emisLe: Date; paiements: unknown; tva: unknown }): string {
  return createHash("sha256").update(canonique([precedente, t.numero, t.sorte, t.total, t.pourboire, t.emisLe.toISOString(), t.paiements, t.tva])).digest("hex");
}
/** Contrôle une suite de tickets : pas de trou dans les numéros, chaîne d'empreintes intacte. Rend le premier problème trouvé. */
export function controlerChaine(tickets: { numero: number; sorte: string; total: number; pourboire: number; emisLe: Date; paiements: unknown; tva: unknown; precedente: string; empreinte: string }[]): { ok: boolean; probleme: string | null } {
  let avant = "", n = 0;
  for (const t of [...tickets].sort((a, b) => a.numero - b.numero)) {
    n += 1;
    if (t.numero !== n) return { ok: false, probleme: `Il manque le ticket n° ${n} : la suite saute au n° ${t.numero}.` };
    if (t.precedente !== avant) return { ok: false, probleme: `Le ticket n° ${t.numero} ne suit pas le ticket d'avant : la chaîne est rompue.` };
    if (empreinteTicket(t.precedente, t) !== t.empreinte) return { ok: false, probleme: `Le ticket n° ${t.numero} a été modifié depuis son émission.` };
    avant = t.empreinte;
  }
  return { ok: true, probleme: null };
}

export interface TicketTexte {
  numero: number; sorte: "vente" | "annulation" | "remboursement"; emisLe: Date; lignes: LigneTicket[]; remise: number; tva: LigneTva[]; total: number; paiements: PaiementVerifie[];
  corrige?: number | null; raison?: string | null; certifie: boolean; vendeur: { nom: string; adresse?: string | null; codePostal?: string | null; ville?: string | null; numeroTva?: string | null };
}
const dateLongue = (d: Date, fuseau: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, dateStyle: "short", timeStyle: "short" }).format(d);
/** Le texte du ticket, à imprimer ou à afficher. Un duplicata le dit en tête (rang : 1er, 2e…). Un ticket non certifié le dit aussi. */
export function texteTicket(t: TicketTexte, o: { fuseau?: string; entete?: string; pied?: string; duplicata?: number } = {}): string {
  const fuseau = o.fuseau ?? "Europe/Brussels", v = t.vendeur;
  const titre = t.sorte === "vente" ? "TICKET" : t.sorte === "annulation" ? "TICKET D'ANNULATION" : "TICKET DE REMBOURSEMENT";
  const l = [...(o.duplicata ? [`*** DUPLICATA n° ${o.duplicata} ***`, ""] : []), ...(o.entete ? [o.entete] : []), v.nom, [v.adresse, [v.codePostal, v.ville].filter(Boolean).join(" ")].filter(Boolean).join(", "), v.numeroTva ? `TVA ${v.numeroTva}` : "", "",
    `${titre} n° ${t.numero}`, dateLongue(t.emisLe, fuseau), ...(t.corrige ? [`Corrige le ticket n° ${t.corrige}${t.raison ? ` : ${t.raison}` : ""}`] : []), ""].filter((x, i, a) => x !== "" || a[i - 1] !== "");
  for (const x of t.lignes) l.push(`${x.quantite} x ${x.libelle} : ${ecrireMontant(x.prixUnitaire * x.quantite)}`);
  if (t.remise > 0) l.push(`Remise : ${ecrireMontant(-t.remise)}`);
  l.push("");
  for (const x of t.tva) l.push(`TVA ${ecrireTaux(x.taux)} : ${ecrireMontant(x.ht)} hors taxes, ${ecrireMontant(x.tva)} de TVA`);
  l.push(`Total : ${ecrireMontant(t.total)}`);
  for (const p of t.paiements) l.push(`${LIBELLES[p.moyen] ?? p.moyen} : ${ecrireMontant(p.montant + p.pourboire)}${p.pourboire ? ` (dont ${ecrireMontant(p.pourboire)} de pourboire)` : ""}${p.rendu ? `, remis ${ecrireMontant(p.remis)}, rendu ${ecrireMontant(p.rendu)}` : ""}`);
  if (o.pied) l.push("", o.pied);
  if (!t.certifie) l.push("", "TICKET NON CERTIFIÉ : sans valeur fiscale.");
  return l.join("\n");
}
/** Le texte d'un rapport X ou Z. */
export function texteRapport(r: Rapport, o: { titre: string; fuseau?: string; le: Date; certifie: boolean }): string {
  const l = [o.titre, dateLongue(o.le, o.fuseau ?? "Europe/Brussels"), "", `Tickets : ${r.tickets}${r.premier !== null ? ` (du n° ${r.premier} au n° ${r.dernier})` : ""}`,
    `Ventes : ${r.ventes.nombre} pour ${ecrireMontant(r.ventes.total)}`, `Annulations : ${r.annulations.nombre} pour ${ecrireMontant(r.annulations.total)}`, `Remboursements : ${r.remboursements.nombre} pour ${ecrireMontant(r.remboursements.total)}`,
    `Total net : ${ecrireMontant(r.total)}`, "", ...r.parMoyen.map((m) => `${LIBELLES[m.moyen] ?? m.moyen} : ${ecrireMontant(m.encaisse)}${m.pourboires ? ` + ${ecrireMontant(m.pourboires)} de pourboires` : ""}`), "",
    ...r.parTaux.map((t) => `TVA ${ecrireTaux(t.taux)} : ${ecrireMontant(t.ht)} hors taxes, ${ecrireMontant(t.tva)} de TVA, ${ecrireMontant(t.ttc)} toutes taxes comprises`), "",
    `Espèces apportées : ${ecrireMontant(r.mouvements.apports)}, retirées : ${ecrireMontant(r.mouvements.retraits)}`, `Duplicatas imprimés : ${r.duplicatas}`];
  if (!o.certifie) l.push("", "NON CERTIFIÉ : sans valeur fiscale.");
  return l.join("\n");
}
