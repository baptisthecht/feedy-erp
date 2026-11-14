/**
 * Le calcul des chiffres (A36). Aucune base de données ici.
 *
 * Une seule définition, celle de l'addition (salle/calcul.ts) : un plat est dû une fois envoyé, ni annulé ni offert ; la remise se répartit
 * sur les lignes sans perdre un centime ; le pourboire est à part. Le chiffre d'une période est la somme des additions ouvertes pendant
 * cette période (règle A36-R1), et chaque découpage (jour, heure, catégorie, plat…) retombe sur ce total au centime.
 * Hors taxes : la TVA de chaque ticket, calculée par taux comme sur le ticket, est répartie sur ses lignes. La somme des lignes fait donc le ticket.
 */
import { type Horaires, repartir } from "@feedy/core";
import { type AdditionCalculee, calculerAddition, estDue, type LigneDue } from "../salle/calcul.js";
import { joursDe, type Moment, momentLocal, type NomService, type Periode, serviceDe } from "./periode.js";

/** Un montant, toujours donné des trois façons : il n'y a jamais à deviner (règle A36-R3). */
export interface Montant { ttc: number; tva: number; ht: number }
export interface LigneLue extends LigneDue { platId: string; categorie: string | null; raison: string | null; envoyeeLe: Date | null; preteLe: Date | null }
export interface PaiementLu { montant: number; pourboire: number; statut: string; moyen: string; expireLe: Date | null; creeLe: Date }
export interface CommandeLue {
  id: string; numero: number; canal: string; table: string | null; zone: string | null; serveurId: string | null; couverts: number;
  ouverteLe: Date; fermeeLe: Date | null;
  lignes: LigneLue[]; remises: { sorte: "pourcent" | "montant"; valeur: number }[]; paiements: PaiementLu[];
}
export interface Compte { nombre: number; montant: number }
export interface AdditionDetaillee extends Montant {
  commande: CommandeLue; addition: AdditionCalculee; moment: Moment; service: NomService;
  /** Les lignes dues, avec leur part du ticket après remise. */
  lignes: (Montant & { ligne: LigneLue; moment: Moment })[];
  remises: Compte; offerts: Compte; annulations: Compte;
}
export interface Reperes { fuseau: string; horaires?: Horaires; coupure?: string; maintenant?: Date }

/**
 * Quand deux tables sont réunies, la commande de la table absorbée reste en base, fermée, vide et sans table : tout est passé sur l'autre addition.
 * Ce n'est pas une visite : elle ne compte ni dans les couverts, ni dans le ticket moyen, ni ailleurs.
 */
export const estAbsorbee = (c: CommandeLue): boolean => c.canal === "table" && c.table === null && c.fermeeLe !== null && !c.lignes.length && !c.paiements.length;

export const SANS_CATEGORIE = "Sans catégorie", SANS_ZONE = "Sans zone", SANS_SERVEUR = "aucun";
const zero = (): Montant => ({ ttc: 0, tva: 0, ht: 0 });
const plus = (a: Montant, b: Montant) => { a.ttc += b.ttc; a.tva += b.tva; a.ht += b.ht; };
const brut = (l: LigneDue) => l.prixUnitaire * l.quantite;
const compter = (ls: LigneDue[]): Compte => ({ nombre: ls.length, montant: ls.reduce((a, l) => a + brut(l), 0) });
const moyenne = (total: number, n: number): number | null => (n > 0 ? Math.round(total / n) : null);

/** Une addition et la part de chacune de ses lignes. Le total est celui de calculerAddition, sans le recalculer autrement. */
export function detaillerAddition(c: CommandeLue, r: Reperes): AdditionDetaillee {
  const addition = calculerAddition({ lignes: c.lignes, remises: c.remises, paiements: c.paiements, maintenant: r.maintenant });
  const dues = c.lignes.filter(estDue), bruts = dues.map(brut), parts = repartir(addition.remise, bruts);
  const nets = bruts.map((b, i) => b - parts[i]!), tvas = nets.map(() => 0);
  for (const t of addition.tva) {
    const rangs = dues.flatMap((l, i) => (l.tauxTva === t.taux ? [i] : []));
    repartir(t.tva, rangs.map((i) => nets[i]!)).forEach((part, k) => { tvas[rangs[k]!] = part; });
  }
  const moment = momentLocal(c.ouverteLe, r.fuseau), tva = addition.tva.reduce((a, t) => a + t.tva, 0);
  return {
    commande: c, addition, moment, service: serviceDe(moment, r.horaires, r.coupure), ttc: addition.total, tva, ht: addition.total - tva,
    lignes: dues.map((ligne, i) => ({ ligne, ttc: nets[i]!, tva: tvas[i]!, ht: nets[i]! - tvas[i]!, moment: ligne.envoyeeLe ? momentLocal(ligne.envoyeeLe, r.fuseau) : moment })),
    remises: { nombre: c.remises.length, montant: addition.remise }, offerts: compter(c.lignes.filter((l) => l.offert && estDue({ etat: l.etat, offert: false }))),
    annulations: compter(c.lignes.filter((l) => l.etat === "annulee")),
  };
}

export interface Resume {
  /** Le chiffre d'affaires : ce qui est dû, remises déduites, pourboires non compris. */
  total: Montant;
  /** Les additions qui ont au moins un plat envoyé. */
  additions: number;
  couverts: number;
  ticketMoyen: { parAddition: { ttc: number; ht: number } | null; parCouvert: { ttc: number; ht: number } | null };
  remises: Compte; offerts: Compte; annulations: Compte;
  pourboires: number;
  /** Déjà payé sur ces additions, pourboires non compris. Encaissé + reste à payer = chiffre. */
  encaisse: number; resteAPayer: number;
  /** De l'envoi en cuisine à « prêt », en minutes. */
  attenteCuisine: { minutes: number | null; plats: number };
  /** De l'ouverture de la table à sa libération, en minutes. */
  occupation: { minutes: number | null; tables: number };
  /** Couverts à table, rapportés aux places de la salle, pour chaque service où il y a eu du monde. En pourcentage. */
  remplissage: { pourcent: number | null; places: number; services: number };
}
export interface Chiffres {
  resume: Resume;
  parTaux: ({ taux: number } & Montant)[];
  parJour: ({ jour: string; additions: number; couverts: number } & Montant)[];
  parHeure: ({ heure: number; additions: number } & Montant)[];
  parService: ({ service: NomService; additions: number; couverts: number } & Montant)[];
  parCanal: ({ canal: string; additions: number; couverts: number } & Montant)[];
  parZone: ({ zone: string; additions: number; couverts: number } & Montant)[];
  parCategorie: ({ categorie: string; quantite: number } & Montant)[];
  parPlat: ({ platId: string; nom: string; categorie: string; quantite: number } & Montant)[];
  parServeur: ({ serveurId: string; nom: string; additions: number; couverts: number; ticketMoyen: number | null } & Montant)[];
  parMoyen: { moyen: string; nombre: number; montant: number; pourboires: number }[];
}

type Groupe = Montant & { additions: Set<string>; couverts: number; quantite: number };
class Groupes<K extends string | number> {
  readonly m = new Map<K, Groupe>();
  de(cle: K): Groupe { let g = this.m.get(cle); if (!g) this.m.set(cle, g = { ...zero(), additions: new Set(), couverts: 0, quantite: 0 }); return g; }
  /** Une addition entière entre dans un groupe. */
  addition(cle: K, a: AdditionDetaillee) { const g = this.de(cle); plus(g, a); g.couverts += a.commande.couverts; if (a.lignes.length || a.offerts.nombre) g.additions.add(a.commande.id); }
  /** Une ligne entre dans un groupe. */
  ligne(cle: K, a: AdditionDetaillee, l: AdditionDetaillee["lignes"][number]) { const g = this.de(cle); plus(g, l); g.quantite += l.ligne.quantite; g.additions.add(a.commande.id); }
  liste(): [K, Groupe][] { return [...this.m.entries()]; }
}
const montant = (g: Montant): Montant => ({ ttc: g.ttc, tva: g.tva, ht: g.ht });

export function resumer(as: AdditionDetaillee[], places = 0): Resume {
  const total = zero();
  for (const a of as) plus(total, a);
  const servies = as.filter((a) => a.lignes.length || a.offerts.nombre), additions = servies.length, couverts = as.reduce((n, a) => n + a.commande.couverts, 0);
  const somme = (f: (a: AdditionDetaillee) => Compte): Compte => as.reduce((t, a) => ({ nombre: t.nombre + f(a).nombre, montant: t.montant + f(a).montant }), { nombre: 0, montant: 0 });
  const attentes = as.flatMap((a) => a.commande.lignes.filter((l) => l.etat !== "annulee" && l.envoyeeLe && l.preteLe).map((l) => l.preteLe!.getTime() - l.envoyeeLe!.getTime()));
  const durees = as.filter((a) => a.commande.table !== null && a.commande.fermeeLe).map((a) => a.commande.fermeeLe!.getTime() - a.commande.ouverteLe.getTime());
  const enMinutes = (ms: number[]) => (ms.length ? Math.round(ms.reduce((x, y) => x + y, 0) / ms.length / 60000) : null);
  const aTable = as.filter((a) => a.commande.canal === "table"), services = new Set(aTable.map((a) => `${a.moment.date} ${a.service}`)).size;
  return {
    total, additions, couverts,
    ticketMoyen: { parAddition: additions ? { ttc: moyenne(total.ttc, additions)!, ht: moyenne(total.ht, additions)! } : null, parCouvert: couverts && additions ? { ttc: moyenne(total.ttc, couverts)!, ht: moyenne(total.ht, couverts)! } : null },
    remises: somme((a) => a.remises), offerts: somme((a) => a.offerts), annulations: somme((a) => a.annulations),
    pourboires: as.reduce((n, a) => n + a.addition.pourboires, 0), encaisse: as.reduce((n, a) => n + a.addition.paye, 0), resteAPayer: as.reduce((n, a) => n + a.addition.reste, 0),
    attenteCuisine: { minutes: enMinutes(attentes), plats: attentes.length }, occupation: { minutes: enMinutes(durees), tables: durees.length },
    remplissage: { pourcent: places > 0 && services > 0 ? Math.round((aTable.reduce((n, a) => n + a.commande.couverts, 0) * 100) / (places * services)) : null, places, services },
  };
}

/** Tous les chiffres d'une période, à partir des commandes ouvertes pendant cette période. */
export function calculerChiffres(commandes: CommandeLue[], o: Reperes & { periode: Periode; places?: number; noms?: Record<string, string> }): Chiffres {
  const as = commandes.map((c) => detaillerAddition(c, o));
  const jours = new Groupes<string>(), heures = new Groupes<number>(), services = new Groupes<NomService>(), canaux = new Groupes<string>(), zones = new Groupes<string>(), serveurs = new Groupes<string>();
  const categories = new Groupes<string>(), plats = new Groupes<string>(), taux = new Groupes<number>();
  const nomsPlats = new Map<string, { nom: string; categorie: string }>(), moyens = new Map<string, { nombre: number; montant: number; pourboires: number }>();
  for (const jour of joursDe(o.periode)) jours.de(jour);
  for (const a of as) {
    jours.addition(a.moment.date, a); services.addition(a.service, a); canaux.addition(a.commande.canal, a); zones.addition(a.commande.zone ?? SANS_ZONE, a); serveurs.addition(a.commande.serveurId ?? SANS_SERVEUR, a);
    for (const l of a.lignes) {
      const categorie = l.ligne.categorie ?? SANS_CATEGORIE;
      heures.ligne(l.moment.heure, a, l); categories.ligne(categorie, a, l); plats.ligne(l.ligne.platId, a, l); taux.ligne(l.ligne.tauxTva, a, l);
      nomsPlats.set(l.ligne.platId, { nom: l.ligne.nom, categorie });
    }
    for (const p of a.commande.paiements.filter((x) => x.statut === "reussi")) {
      const m = moyens.get(p.moyen) ?? { nombre: 0, montant: 0, pourboires: 0 };
      m.nombre++; m.montant += p.montant; m.pourboires += p.pourboire; moyens.set(p.moyen, m);
    }
  }
  const parAddition = <K extends string | number, N extends string>(g: Groupes<K>, nom: N) => g.liste().map(([cle, x]) => ({ [nom]: cle, additions: x.additions.size, couverts: x.couverts, ...montant(x) }) as { [P in N]: K } & { additions: number; couverts: number } & Montant);
  const decroissant = <T extends Montant>(l: T[]) => l.sort((a, b) => b.ttc - a.ttc);
  return {
    resume: resumer(as, o.places),
    parTaux: taux.liste().sort((a, b) => a[0] - b[0]).map(([t, x]) => ({ taux: t, ...montant(x) })),
    parJour: parAddition(jours, "jour").sort((a, b) => a.jour.localeCompare(b.jour)),
    parHeure: heures.liste().sort((a, b) => a[0] - b[0]).map(([heure, x]) => ({ heure, additions: x.additions.size, ...montant(x) })),
    parService: parAddition(services, "service").sort((a, b) => a.service.localeCompare(b.service)),
    parCanal: decroissant(parAddition(canaux, "canal")), parZone: decroissant(parAddition(zones, "zone")),
    parCategorie: decroissant(categories.liste().map(([categorie, x]) => ({ categorie, quantite: x.quantite, ...montant(x) }))),
    parPlat: plats.liste().map(([platId, x]) => ({ platId, ...nomsPlats.get(platId)!, quantite: x.quantite, ...montant(x) })).sort((a, b) => b.quantite - a.quantite || b.ttc - a.ttc),
    parServeur: decroissant(serveurs.liste().map(([serveurId, x]) => ({ serveurId, nom: serveurId === SANS_SERVEUR ? "Sans serveur" : o.noms?.[serveurId] ?? "Ancien membre", additions: x.additions.size, couverts: x.couverts, ticketMoyen: moyenne(x.ttc, x.additions.size), ...montant(x) }))),
    parMoyen: [...moyens.entries()].map(([moyen, m]) => ({ moyen, ...m })).sort((a, b) => b.montant - a.montant),
  };
}

/** Ce qui désigne un chiffre : un jour, une heure, un plat… Plusieurs critères se combinent. */
export interface Filtre { jour?: string; heure?: number; service?: NomService; canal?: string; zone?: string; categorie?: string; platId?: string; serveurId?: string; moyen?: string; tauxTva?: number }
export interface AdditionVue extends Montant {
  commandeId: string; numero: number; table: string | null; zone: string | null; canal: string; jour: string; heure: string; service: NomService; serveurId: string | null; serveur: string; couverts: number;
  remise: number; offerts: number; annulations: number; pourboires: number; paye: number; reste: number; reglee: boolean;
  /** La part de cette addition dans le chiffre demandé : l'addition entière, ou seulement les lignes de l'heure, du plat, de la catégorie ou du taux demandés. */
  part: Montant;
  /** Ce qui a été encaissé sur cette addition, par le moyen de paiement demandé s'il y en a un. */
  encaisse: number;
}

/**
 * Les additions qui composent un chiffre (règle A36-R2). La somme des « part » est exactement le chiffre affiché ;
 * avec un moyen de paiement, c'est la somme des « encaisse » qui fait le montant de ce moyen.
 */
export function additionsDe(commandes: CommandeLue[], f: Filtre, o: Reperes & { noms?: Record<string, string> }): AdditionVue[] {
  const parLigne = f.heure !== undefined || f.categorie !== undefined || f.platId !== undefined || f.tauxTva !== undefined;
  const vues: AdditionVue[] = [];
  for (const c of commandes) {
    const a = detaillerAddition(c, o);
    if ((f.jour && a.moment.date !== f.jour) || (f.service && a.service !== f.service) || (f.canal && c.canal !== f.canal) || (f.zone && (c.zone ?? SANS_ZONE) !== f.zone) || (f.serveurId && (c.serveurId ?? SANS_SERVEUR) !== f.serveurId)) continue;
    const lignes = a.lignes.filter((l) => (f.heure === undefined || l.moment.heure === f.heure) && (f.categorie === undefined || (l.ligne.categorie ?? SANS_CATEGORIE) === f.categorie) && (f.platId === undefined || l.ligne.platId === f.platId) && (f.tauxTva === undefined || l.ligne.tauxTva === f.tauxTva));
    const paiements = c.paiements.filter((p) => p.statut === "reussi" && (!f.moyen || p.moyen === f.moyen));
    if ((parLigne && !lignes.length) || (f.moyen && !paiements.length)) continue;
    const part = zero();
    if (parLigne) for (const l of lignes) plus(part, l); else plus(part, a);
    vues.push({
      commandeId: c.id, numero: c.numero, table: c.table, zone: c.zone, canal: c.canal, jour: a.moment.date, heure: a.moment.hhmm, service: a.service, serveurId: c.serveurId,
      serveur: c.serveurId ? o.noms?.[c.serveurId] ?? "Ancien membre" : "Sans serveur", couverts: c.couverts, ttc: a.ttc, tva: a.tva, ht: a.ht,
      remise: a.remises.montant, offerts: a.offerts.montant, annulations: a.annulations.montant, pourboires: a.addition.pourboires, paye: a.addition.paye, reste: a.addition.reste, reglee: a.addition.reglee,
      part, encaisse: paiements.reduce((n, p) => n + p.montant, 0),
    });
  }
  return vues;
}

export interface Ecart { valeur: number; pourcent: number | null }
const ecart = (a: number, b: number): Ecart => ({ valeur: a - b, pourcent: b > 0 ? Math.round(((a - b) * 1000) / b) / 10 : null });
/** Compare deux périodes : l'écart en valeur, et en pourcentage quand la période de référence n'est pas vide (règles A36-F5 et A36-F6). */
export function comparer(a: Resume, b: Resume) {
  return {
    chiffre: ecart(a.total.ttc, b.total.ttc), chiffreHt: ecart(a.total.ht, b.total.ht), additions: ecart(a.additions, b.additions), couverts: ecart(a.couverts, b.couverts),
    ticketMoyen: ecart(a.ticketMoyen.parAddition?.ttc ?? 0, b.ticketMoyen.parAddition?.ttc ?? 0),
  };
}

/** Où l'on en est par rapport aux objectifs du restaurant (réglage « chiffres »). */
export function objectifs(r: Resume, reglage: unknown) {
  const x = (reglage ?? {}) as { objectifJour?: unknown; objectifTicketMoyen?: unknown };
  const cible = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
  const jour = cible(x.objectifJour), ticket = cible(x.objectifTicketMoyen), moyen = r.ticketMoyen.parAddition?.ttc ?? 0;
  return {
    chiffreDuJour: jour ? { objectif: jour, atteint: r.total.ttc >= jour, manque: Math.max(0, jour - r.total.ttc), pourcent: Math.round((r.total.ttc * 100) / jour) } : null,
    ticketMoyen: ticket ? { objectif: ticket, atteint: moyen >= ticket, manque: Math.max(0, ticket - moyen), pourcent: Math.round((moyen * 100) / ticket) } : null,
  };
}
