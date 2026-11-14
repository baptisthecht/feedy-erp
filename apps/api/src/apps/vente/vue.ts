/**
 * Les calculs de la vente hors de la table : créneaux, zones de livraison, étapes d'une commande en ligne, écran « commande prête », écran du passe.
 * Aucune base de données ici : les mêmes règles servent sur les écrans et se testent seules.
 */
import { ecrireMontant, type Fermeture, type Horaires } from "@feedy/core";

// ---------- Les réglages de la commande en ligne
export interface Zone { nom: string; codesPostaux: string[]; frais: number; /** Minimum de commande propre à la zone. Vide : celui du restaurant. */ minimum?: number }
export interface ReglagesEnLigne {
  retrait: boolean;
  livraison: boolean;
  /** Minutes entre la commande et le moment où elle est prête. */
  delaiPreparation: number;
  /** Minutes de trajet, ajoutées pour une livraison. */
  delaiLivraison: number;
  /** Minutes entre deux créneaux. */
  pasCreneau: number;
  /** Nombre de commandes acceptées par créneau, pour ne pas noyer la cuisine. Vide : pas de limite. */
  parCreneau: number | null;
  /** Jusqu'à combien de jours à l'avance on peut commander. 0 : le jour même seulement. */
  joursAvance: number;
  /** Minimum de commande, en centimes, hors frais de livraison. */
  minimum: number;
  zones: Zone[];
  /** « auto » : une commande payée part en cuisine sans personne. « manuelle » : quelqu'un l'accepte ou la refuse. */
  acceptation: "auto" | "manuelle";
}
export const REGLAGES_PAR_DEFAUT: ReglagesEnLigne = { retrait: true, livraison: false, delaiPreparation: 20, delaiLivraison: 15, pasCreneau: 15, parCreneau: null, joursAvance: 1, minimum: 0, zones: [], acceptation: "auto" };
export type Mode = "retrait" | "livraison";

export const codePostal = (s: string) => s.replace(/\s+/g, "").toUpperCase();
/** Les réglages enregistrés, complétés par les valeurs par défaut. */
export function lireReglages(brut: unknown): ReglagesEnLigne {
  return { ...REGLAGES_PAR_DEFAUT, ...(brut && typeof brut === "object" ? (brut as Partial<ReglagesEnLigne>) : {}) };
}
/** Dit ce qui ne va pas dans des réglages saisis, ou rien si tout est bon. */
export function verifierReglages(r: ReglagesEnLigne): string | null {
  const entier = (n: unknown, min: number, max: number) => typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
  if (typeof r.retrait !== "boolean" || typeof r.livraison !== "boolean") return "Indiquez si vous proposez le retrait, la livraison, ou les deux.";
  if (!r.retrait && !r.livraison) return "Proposez au moins le retrait ou la livraison. Pour arrêter les commandes un moment, mettez-les en pause.";
  if (!entier(r.delaiPreparation, 0, 240)) return "Indiquez le délai de préparation en minutes, entre 0 et 240.";
  if (!entier(r.delaiLivraison, 0, 180)) return "Indiquez le délai de livraison en minutes, entre 0 et 180.";
  if (!entier(r.pasCreneau, 5, 120)) return "Indiquez la durée d'un créneau en minutes, entre 5 et 120.";
  if (r.parCreneau !== null && !entier(r.parCreneau, 1, 999)) return "Indiquez le nombre de commandes par créneau, ou laissez vide pour ne pas le limiter.";
  if (!entier(r.joursAvance, 0, 14)) return "Indiquez jusqu'à combien de jours à l'avance on peut commander, entre 0 et 14.";
  if (!entier(r.minimum, 0, 100000)) return "Le minimum de commande doit être un montant positif.";
  if (r.acceptation !== "auto" && r.acceptation !== "manuelle") return "Choisissez si les commandes sont acceptées d'office ou une par une.";
  if (!Array.isArray(r.zones)) return "Les zones de livraison sont mal formées.";
  const vus = new Set<string>();
  for (const z of r.zones) {
    if (!z || typeof z.nom !== "string" || !z.nom.trim()) return "Donnez un nom à chaque zone de livraison.";
    if (!Array.isArray(z.codesPostaux) || !z.codesPostaux.length) return `Indiquez au moins un code postal pour la zone « ${z.nom} ».`;
    if (!entier(z.frais, 0, 100000)) return `Indiquez les frais de livraison de la zone « ${z.nom} ».`;
    if (z.minimum !== undefined && !entier(z.minimum, 0, 100000)) return `Le minimum de commande de la zone « ${z.nom} » doit être un montant positif.`;
    for (const c of z.codesPostaux) {
      if (typeof c !== "string" || !/^[0-9A-Z-]{2,10}$/.test(codePostal(c))) return `« ${c} » n'est pas un code postal. Vérifiez la zone « ${z.nom} ».`;
      if (vus.has(codePostal(c))) return `Le code postal ${c} est dans deux zones. Gardez-le dans une seule.`;
      vus.add(codePostal(c));
    }
  }
  if (r.livraison && !r.zones.length) return "Pour proposer la livraison, ajoutez au moins une zone avec ses codes postaux et ses frais.";
  return null;
}
/** La zone qui livre ce code postal, ou rien : le restaurant ne livre pas là. */
export function zonePour(r: ReglagesEnLigne, code: string): Zone | undefined {
  const c = codePostal(code);
  return r.zones.find((z) => z.codesPostaux.some((x) => codePostal(x) === c));
}

// ---------- Les créneaux
export interface Moment { date: string; jour: number; heure: string }
export interface Creneau { date: string; heure: string; complet: boolean }
const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const heure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const plusJours = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** 1 = lundi … 7 = dimanche. */
const jourDe = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
export const cleCreneau = (c: { date: string; heure: string }) => `${c.date} ${c.heure}`;
/** Le délai entre le moment où la cuisine s'y met et le créneau du client. */
export const delaiDe = (r: ReglagesEnLigne, mode: Mode) => r.delaiPreparation + (mode === "livraison" ? r.delaiLivraison : 0);

/**
 * Les créneaux proposés au client : le moment où sa commande sera prête à retirer, ou livrée.
 * Ils suivent les horaires de l'établissement et ses fermetures (règle A12-R4), laissent à la cuisine son délai de préparation (A12-F2),
 * vont jusqu'à quelques jours à l'avance (A12-F8), et un créneau qui a atteint sa limite est complet (A12-F9).
 * Sans horaires saisis, aucun créneau : on ne prend pas de commande pour une heure où le restaurant est peut-être fermé.
 */
export function creneaux(d: { horaires?: Horaires; fermetures?: Fermeture[]; maintenant: Moment; reglages: ReglagesEnLigne; mode: Mode; /** Nombre de commandes déjà prises, par créneau (« 2026-11-14 19:30 »). */ prises?: Record<string, number> }): Creneau[] {
  const r = d.reglages, delai = delaiDe(r, d.mode), pas = Math.max(1, r.pasCreneau), liste: Creneau[] = [];
  if (!d.horaires || (d.mode === "retrait" ? !r.retrait : !r.livraison)) return liste;
  for (let i = 0; i <= r.joursAvance; i++) {
    const date = plusJours(d.maintenant.date, i);
    if ((d.fermetures ?? []).some((f) => f.du <= date && date <= f.au)) continue;
    for (const [de, a] of d.horaires[String(jourDe(date))] ?? []) {
      // la cuisine s'y met à l'ouverture du service, ou maintenant si le service est en cours
      const debut = Math.max(minutes(de), i === 0 ? minutes(d.maintenant.heure) : 0) + delai;
      for (let m = Math.ceil(debut / pas) * pas; m <= minutes(a); m += pas) {
        const c = { date, heure: heure(m) };
        liste.push({ ...c, complet: r.parCreneau !== null && (d.prises?.[cleCreneau(c)] ?? 0) >= r.parCreneau });
      }
    }
  }
  return liste;
}

// ---------- Les étapes d'une commande en ligne
export type Etape = "a-payer" | "expiree" | "en-attente" | "acceptee" | "en-preparation" | "prete" | "partie" | "retiree" | "refusee";
export interface CommandeSuivie { canal: string; payeeLe: Date | null; accepteeLe: Date | null; refuseeLe: Date | null; remiseLe: Date | null; fermeeLe: Date | null }
const EN_CUISINE = new Set(["envoyee", "en-preparation", "prete", "servie"]);
/** L'étape que voit le client. Celles de la cuisine se lisent sur les lignes : « prête » seulement quand tous les plats le sont. */
export function etapeDe(c: CommandeSuivie, lignes: { etat: string }[]): Etape {
  if (c.refuseeLe) return "refusee";
  if (c.remiseLe) return c.canal === "livraison" ? "partie" : "retiree";
  if (!c.payeeLe) return c.fermeeLe ? "expiree" : "a-payer";
  if (!c.accepteeLe) return "en-attente";
  const parties = lignes.filter((l) => EN_CUISINE.has(l.etat));
  if (!parties.length) return "acceptee";
  if (parties.every((l) => l.etat === "prete" || l.etat === "servie")) return "prete";
  return parties.some((l) => l.etat !== "envoyee") ? "en-preparation" : "acceptee";
}
/** Les étapes dans l'ordre, pour dessiner le suivi. */
export const etapesDe = (mode: Mode): Etape[] => ["acceptee", "en-preparation", "prete", mode === "livraison" ? "partie" : "retiree"];
export const modeDe = (canal: string): Mode => (canal === "livraison" ? "livraison" : "retrait");
export const prenomDe = (nom: string | null | undefined) => nom?.trim().split(/\s+/)[0] ?? "";

/**
 * Le message envoyé au client à chaque étape (A12-F11). Ton : vouvoiement, phrases simples, dire quoi faire ensuite (docs/TON.md).
 * Rend rien pour une étape qui ne s'annonce pas.
 */
export function messageEtape(etape: Etape | "recue", p: { restaurant: string; numero: number; prenom: string; mode: Mode; lien: string; quand: string; adresseRestaurant: string; adresseLivraison: string | null; raison: string | null; rembourse: number }): { sujet: string; corps: string } | null {
  const n = `n° ${p.numero}`, suivre = `Vous pouvez suivre votre commande ici :\n${p.lien}`;
  const phrases: Partial<Record<Etape | "recue", string[]>> = {
    recue: [`${p.restaurant} a bien reçu votre commande ${n}. Le restaurant doit encore la confirmer : vous recevrez un message dès que ce sera fait.`, suivre],
    acceptee: [`${p.restaurant} a accepté votre commande ${n}. ${p.mode === "livraison" ? `Elle sera livrée ${p.quand}.` : `Elle sera prête à retirer ${p.quand}.`}`, suivre],
    "en-preparation": [`Votre commande ${n} est en préparation.`, suivre],
    prete: [p.mode === "livraison" ? `Votre commande ${n} est prête. Elle part bientôt en livraison.` : `Votre commande ${n} est prête. Vous pouvez venir la retirer${p.adresseRestaurant ? ` : ${p.adresseRestaurant}` : ""}.`, suivre],
    partie: [`Votre commande ${n} est partie.${p.adresseLivraison ? ` Elle arrive à cette adresse : ${p.adresseLivraison}.` : ""}`, suivre],
    retiree: [`Votre commande ${n} a été retirée. Merci de votre visite.`],
    refusee: [`${p.restaurant} ne peut pas préparer votre commande ${n}.${p.raison ? ` La raison : ${p.raison}` : ""}`,
      p.rembourse > 0 ? `Votre paiement de ${ecrireMontant(p.rembourse)} vous est remboursé. Vous n'avez rien à faire.` : `Rien ne vous est débité.`],
  };
  const sujets: Partial<Record<Etape | "recue", string>> = { recue: "est bien reçue", acceptee: "est acceptée", "en-preparation": "est en préparation", prete: "est prête", partie: "est partie", retiree: "a été retirée", refusee: "ne peut pas être préparée" };
  const corps = phrases[etape];
  if (!corps) return null;
  return { sujet: `Votre commande ${n} ${sujets[etape]}, ${p.restaurant}`, corps: [`Bonjour ${p.prenom},`.replace(" ,", ","), ...corps, p.restaurant].join("\n\n") };
}

// ---------- L'écran « commande prête »
export interface CommandeAffichee { id: string; numero: number; clientNom: string | null; lignes: { etat: string; envoyeeLe: Date | null; preteLe: Date | null }[] }
export interface Affichee { id: string; numero: number; /** Ce que montre l'écran : le numéro ou le prénom, rien d'autre (règle A17-R1). */ affiche: string; depuis: Date | null }
/**
 * Les deux colonnes de l'écran (A17-F4). Une commande n'est « prête » que lorsque tous ses plats partis en cuisine le sont.
 * Les prêtes : la dernière appelée en premier. En préparation : dans l'ordre d'arrivée.
 */
export function colonnes(cs: CommandeAffichee[], afficher: "numero" | "prenom"): { enPreparation: Affichee[]; pretes: Affichee[] } {
  const enPreparation: Affichee[] = [], pretes: Affichee[] = [];
  const temps = (ds: (Date | null)[], sens: "min" | "max") => { const t = ds.filter((x): x is Date => !!x).map((x) => x.getTime()); return t.length ? new Date(sens === "min" ? Math.min(...t) : Math.max(...t)) : null; };
  for (const c of cs) {
    const enCours = c.lignes.filter((l) => l.etat === "envoyee" || l.etat === "en-preparation" || l.etat === "prete");
    if (!enCours.length) continue;
    const affiche = (afficher === "prenom" && prenomDe(c.clientNom)) || String(c.numero);
    if (enCours.every((l) => l.etat === "prete")) pretes.push({ id: c.id, numero: c.numero, affiche, depuis: temps(enCours.map((l) => l.preteLe), "max") });
    else enPreparation.push({ id: c.id, numero: c.numero, affiche, depuis: temps(enCours.map((l) => l.envoyeeLe), "min") });
  }
  const t = (a: Affichee) => a.depuis?.getTime() ?? 0;
  return { enPreparation: enPreparation.sort((a, b) => t(a) - t(b) || a.numero - b.numero), pretes: pretes.sort((a, b) => t(b) - t(a) || b.numero - a.numero) };
}
/** Les changements qui font bouger l'écran « commande prête ». L'écran n'apprend que « quelque chose a changé », jamais quoi. */
export const concerneLesCommandes = (type: string) => ["ecran-cuisine.", "prise-de-commande.", "commande-en-ligne.commande.", "ecran-commande-prete."].some((p) => type.startsWith(p));

// ---------- L'écran du passe
export interface LignePasse { id: string; commandeId: string; envoi: number | null; nom: string; quantite: number; options: string[]; note: string | null; poste: string | null; etat: string; envoyeeLe: Date | null; preteLe: Date | null }
export interface CommandePasse { id: string; numero: number; canal: string; table: string | null; client: string | null; allergies: string | null }
export interface Depart {
  commandeId: string; envoi: number; numero: number; canal: string; table: string | null; client: string | null; allergies: string | null;
  /** Vrai quand tous les plats de cet envoi sont prêts : la table peut partir (règle A23-R1). */
  pret: boolean;
  /** L'ordre de départ, parmi ce qui est prêt : 1 part en premier. Vide tant qu'il manque un plat. */
  rang: number | null;
  envoyeLe: Date | null; pretLe: Date | null; minutes: number;
  prets: { id: string; nom: string; quantite: number; options: string[]; note: string | null; poste: string | null }[];
  /** Ce qui manque encore, avec son poste et où il en est (A23-F5). */
  manquants: { id: string; nom: string; quantite: number; options: string[]; note: string | null; poste: string | null; etat: string }[];
  postesManquants: string[];
}
/**
 * Le passe : pour chaque table (ou commande à emporter) et chaque envoi, tous postes confondus, ce qui est prêt et ce qui manque (A23-F1, F2).
 * Ordre de départ (A23-F4) : d'abord ce qui est prêt, celui qui attend depuis le plus longtemps en tête ; puis ce qui se prépare, dans l'ordre d'arrivée.
 * Un plat servi a quitté le passe ; un plat annulé n'y compte pas.
 */
export function calculerPasse(commandes: CommandePasse[], lignes: LignePasse[], maintenant = new Date()): Depart[] {
  const parCommande = new Map(commandes.map((c) => [c.id, c])), departs = new Map<string, Depart>();
  const max = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a > b ? a : b), min = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a < b ? a : b);
  for (const l of lignes) {
    const c = parCommande.get(l.commandeId);
    if (!c || l.envoi === null || !["envoyee", "en-preparation", "prete"].includes(l.etat)) continue;
    const cle = `${l.commandeId}:${l.envoi}`;
    const d = departs.get(cle) ?? { commandeId: c.id, envoi: l.envoi, numero: c.numero, canal: c.canal, table: c.table, client: c.client, allergies: c.allergies, pret: true, rang: null, envoyeLe: null, pretLe: null, minutes: 0, prets: [], manquants: [], postesManquants: [] };
    const plat = { id: l.id, nom: l.nom, quantite: l.quantite, options: l.options, note: l.note, poste: l.poste };
    d.envoyeLe = min(d.envoyeLe, l.envoyeeLe);
    if (l.etat === "prete") { d.prets.push(plat); d.pretLe = max(d.pretLe, l.preteLe); }
    else { d.pret = false; d.manquants.push({ ...plat, etat: l.etat }); if (l.poste && !d.postesManquants.includes(l.poste)) d.postesManquants.push(l.poste); }
    departs.set(cle, d);
  }
  const t = (x: Date | null) => x?.getTime() ?? 0;
  const tous = [...departs.values()].map((d) => ({ ...d, pretLe: d.pret ? d.pretLe : null, minutes: Math.max(0, Math.floor((maintenant.getTime() - (d.envoyeLe?.getTime() ?? maintenant.getTime())) / 60000)) }));
  const prets = tous.filter((d) => d.pret).sort((a, b) => t(a.pretLe) - t(b.pretLe) || t(a.envoyeLe) - t(b.envoyeLe) || a.numero - b.numero).map((d, i) => ({ ...d, rang: i + 1 }));
  return [...prets, ...tous.filter((d) => !d.pret).sort((a, b) => t(a.envoyeLe) - t(b.envoyeLe) || a.numero - b.numero)];
}
