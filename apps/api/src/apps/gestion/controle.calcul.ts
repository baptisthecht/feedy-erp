/**
 * Le calcul du Contrôle (A43). Aucune base de données ici.
 * Deux lectures de la même période : « sur les tables de qui » (les additions, donc les mêmes montants que Chiffres)
 * et « qui a fait le geste » (le journal, avec l'heure, l'auteur et la raison).
 * Une alerte signale un écart, elle n'accuse personne (règle A43-R2) : les phrases disent ce qu'on voit et quoi regarder, jamais ce qu'il faut en penser.
 */
import { ecrireMontant } from "@feedy/core";
import { type AdditionDetaillee, type CommandeLue, type Compte, detaillerAddition, type Reperes, SANS_SERVEUR } from "./chiffres.calcul.js";
import { momentLocal } from "./periode.js";

export interface ActionLue { id: number; membreId: string | null; action: string; cible: string | null; donnees: Record<string, unknown>; le: Date; commandeId: string }
export type SorteAction = "annulation" | "remise" | "offert" | "remboursement";
const SORTES: Record<string, SorteAction> = { "commande.ligne.annulee": "annulation", "addition.remise": "remise", "addition.offert": "offert", "addition.remboursement": "remboursement" };

/** Les seuils d'alerte, réglables par restaurant (réglage « controle »). Les pourcentages se lisent sur les ventes d'un serveur. */
export interface Seuils { annulationsPourcent: number; remisesPourcent: number; offertsPourcent: number; tableSansCommandeMinutes: number; additionsRouvertes: number }
export const SEUILS_PAR_DEFAUT: Seuils = { annulationsPourcent: 5, remisesPourcent: 10, offertsPourcent: 5, tableSansCommandeMinutes: 30, additionsRouvertes: 0 };
export function lireSeuils(reglage: unknown): Seuils {
  const s = { ...SEUILS_PAR_DEFAUT }, x = (reglage ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(s) as (keyof Seuils)[]) if (typeof x[k] === "number" && Number.isFinite(x[k]) && (x[k] as number) >= 0) s[k] = x[k] as number;
  return s;
}

export interface ActionVue {
  id: number; sorte: SorteAction; le: Date; jour: string; heure: string; auteurId: string | null; auteur: string;
  commandeId: string; numero: number | null; table: string | null; serveurId: string | null; serveur: string;
  plat: string | null; montant: number; raison: string | null;
  /** L'addition avait déjà reçu un paiement quand le geste a été fait (critère A43-C1). */
  apresEncaissement: boolean;
}
export interface Part extends Compte { /** La part des ventes, en pourcentage à une décimale. Vide quand il n'y a rien à comparer. */ taux: number | null }
export interface LigneServeur { serveurId: string; nom: string; additions: number; chiffre: number; annulations: Part; remises: Part; offerts: Part; rouvertes: Compte;
  /** L'écart avec la moyenne de l'équipe, en points de pourcentage. */
  ecarts: { annulations: number | null; remises: number | null; offerts: number | null } }
export interface Alerte { sorte: "annulations" | "remises" | "offerts" | "table-sans-commande" | "additions-rouvertes"; message: string; valeur: number; seuil: number; serveurId?: string; commandeId?: string }
export interface Controle {
  seuils: Seuils;
  actions: ActionVue[];
  parServeur: LigneServeur[];
  moyenne: { additions: number; chiffre: number; annulations: Part; remises: Part; offerts: Part; rouvertes: Compte };
  parAuteur: { membreId: string | null; nom: string; annulations: Compte; remises: Compte; offerts: Compte; remboursements: Compte }[];
  tablesSansCommande: { commandeId: string; numero: number; table: string | null; serveur: string; ouverteLe: Date; minutes: number; enCours: boolean }[];
  alertes: Alerte[];
}

const vide = (): Compte => ({ nombre: 0, montant: 0 });
const ajouter = (a: Compte, b: Compte) => { a.nombre += b.nombre; a.montant += b.montant; };
/** Ce qui a été retiré, rapporté à ce qui aurait été vendu sans cela. */
const part = (c: Compte, chiffre: number): Part => ({ ...c, taux: c.montant + chiffre > 0 ? Math.round((c.montant * 1000) / (c.montant + chiffre)) / 10 : null });
const pourcent = (t: number) => `${t.toString().replace(".", ",")} %`;
const nombre = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const texte = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Les gestes notés au journal, dans l'ordre, avec ce qu'il faut pour les comprendre : heure, auteur, table, montant, raison (règle A43-F4). */
export function lireActions(actions: ActionLue[], commandes: CommandeLue[], o: { fuseau: string; noms?: Record<string, string> }): ActionVue[] {
  const parId = new Map(commandes.map((c) => [c.id, c])), dejaRemise = new Map<string, number>();
  const nom = (id: string | null) => (id ? o.noms?.[id] ?? "Ancien membre" : "Sans serveur");
  return [...actions].sort((a, b) => a.id - b.id).flatMap((a) => {
    const sorte = SORTES[a.action], c = parId.get(a.commandeId);
    if (!sorte) return [];
    let montant = nombre(a.donnees.montant);
    if (sorte === "remise") { // le journal garde le total des remises de l'addition après chaque geste : la différence est ce geste-ci
      const avant = dejaRemise.get(a.commandeId) ?? 0, total = nombre(a.donnees.remise);
      montant = Math.max(0, total - avant); dejaRemise.set(a.commandeId, total);
    }
    const m = momentLocal(a.le, o.fuseau);
    return [{
      id: a.id, sorte, le: a.le, jour: m.date, heure: m.hhmm, auteurId: a.membreId, auteur: a.membreId ? nom(a.membreId) : "Feedy",
      commandeId: a.commandeId, numero: c?.numero ?? null, table: c?.table ?? null, serveurId: c?.serveurId ?? null, serveur: nom(c?.serveurId ?? null),
      plat: sorte === "annulation" || sorte === "offert" ? a.cible : null, montant, raison: texte(a.donnees.raison),
      apresEncaissement: sorte !== "remboursement" && !!c?.paiements.some((p) => (p.statut === "reussi" || p.statut === "rembourse") && p.creeLe < a.le),
    }];
  });
}

export function calculerControle(commandes: CommandeLue[], actions: ActionLue[], o: Reperes & { noms?: Record<string, string>; seuils?: Seuils }): Controle {
  const seuils = o.seuils ?? SEUILS_PAR_DEFAUT, maintenant = o.maintenant ?? new Date();
  const nom = (id: string | null) => (id ? o.noms?.[id] ?? "Ancien membre" : "Sans serveur");
  const vues = lireActions(actions, commandes, o), as = commandes.map((c) => detaillerAddition(c, o));

  // ---------- Sur les tables de qui : les mêmes additions, donc les mêmes montants, que dans Chiffres
  type Cumul = { additions: number; chiffre: number; annulations: Compte; remises: Compte; offerts: Compte; rouvertes: Compte };
  const neuf = (): Cumul => ({ additions: 0, chiffre: 0, annulations: vide(), remises: vide(), offerts: vide(), rouvertes: vide() });
  const equipe = neuf(), parServeur = new Map<string, Cumul>();
  const cumul = (a: AdditionDetaillee) => { const k = a.commande.serveurId ?? SANS_SERVEUR; let x = parServeur.get(k); if (!x) parServeur.set(k, x = neuf()); return x; };
  for (const a of as) for (const x of [cumul(a), equipe]) {
    if (a.lignes.length || a.offerts.nombre) x.additions++;
    x.chiffre += a.ttc; ajouter(x.annulations, a.annulations); ajouter(x.remises, a.remises); ajouter(x.offerts, a.offerts);
  }
  const parCommande = new Map(as.map((a) => [a.commande.id, a]));
  for (const v of vues.filter((x) => x.sorte === "remboursement")) { const a = parCommande.get(v.commandeId); if (a) for (const x of [cumul(a), equipe]) ajouter(x.rouvertes, { nombre: 1, montant: v.montant }); }
  const moyenne = { additions: equipe.additions, chiffre: equipe.chiffre, annulations: part(equipe.annulations, equipe.chiffre), remises: part(equipe.remises, equipe.chiffre), offerts: part(equipe.offerts, equipe.chiffre), rouvertes: equipe.rouvertes };
  const points = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.round((a - b) * 10) / 10);
  const lignes: LigneServeur[] = [...parServeur.entries()].map(([serveurId, x]) => {
    const annulations = part(x.annulations, x.chiffre), remises = part(x.remises, x.chiffre), offerts = part(x.offerts, x.chiffre);
    return { serveurId, nom: nom(serveurId === SANS_SERVEUR ? null : serveurId), additions: x.additions, chiffre: x.chiffre, annulations, remises, offerts, rouvertes: x.rouvertes,
      ecarts: { annulations: points(annulations.taux, moyenne.annulations.taux), remises: points(remises.taux, moyenne.remises.taux), offerts: points(offerts.taux, moyenne.offerts.taux) } };
  }).sort((a, b) => b.chiffre - a.chiffre);

  // ---------- Qui a fait le geste : le journal
  const auteurs = new Map<string, Controle["parAuteur"][number]>();
  for (const v of vues) {
    const k = v.auteurId ?? "";
    const x = auteurs.get(k) ?? { membreId: v.auteurId, nom: v.auteur, annulations: vide(), remises: vide(), offerts: vide(), remboursements: vide() };
    ajouter(x[v.sorte === "annulation" ? "annulations" : v.sorte === "remise" ? "remises" : v.sorte === "offert" ? "offerts" : "remboursements"], { nombre: 1, montant: v.montant });
    auteurs.set(k, x);
  }

  // ---------- Tables ouvertes longtemps sans qu'aucun plat ne parte en cuisine
  const tablesSansCommande = commandes.filter((c) => c.canal === "table" && !c.lignes.some((l) => l.envoyeeLe || l.etat === "annulee"))
    .map((c) => ({ commandeId: c.id, numero: c.numero, table: c.table, serveur: nom(c.serveurId), ouverteLe: c.ouverteLe, minutes: Math.floor(((c.fermeeLe ?? maintenant).getTime() - c.ouverteLe.getTime()) / 60000), enCours: !c.fermeeLe }))
    .filter((t) => t.minutes >= seuils.tableSansCommandeMinutes);

  // ---------- Les alertes : un écart, un chiffre, un seuil, et quoi regarder
  const alertes: Alerte[] = [];
  const mots = { annulations: ["les annulations", "des annulations"], remises: ["les remises", "des remises"], offerts: ["les plats offerts", "des offerts"] } as const;
  for (const l of lignes) for (const sorte of ["annulations", "remises", "offerts"] as const) {
    const p = l[sorte], seuil = seuils[`${sorte}Pourcent`], moy = moyenne[sorte].taux;
    if (p.taux === null || p.montant === 0 || p.taux <= seuil) continue;
    const ou = l.serveurId === SANS_SERVEUR ? "Sur les tables sans serveur attitré" : `Sur les tables de ${l.nom}`;
    alertes.push({ sorte, serveurId: l.serveurId, valeur: p.taux, seuil,
      message: `${ou}, ${mots[sorte][0]} représentent ${pourcent(p.taux)} des ventes (${ecrireMontant(p.montant)}), au-dessus du seuil de ${pourcent(seuil)}.${moy !== null && lignes.length > 1 ? ` La moyenne de l'équipe est de ${pourcent(moy)}.` : ""} Le détail ${mots[sorte][1]} donne l'heure et la raison de chacune : il y a souvent une explication.` });
  }
  for (const t of tablesSansCommande) alertes.push({ sorte: "table-sans-commande", commandeId: t.commandeId, valeur: t.minutes, seuil: seuils.tableSansCommandeMinutes,
    message: t.enCours ? `La table ${t.table ?? `n° ${t.numero}`} est ouverte depuis ${t.minutes} minutes sans commande envoyée en cuisine. Vérifiez qu'elle est bien occupée, ou libérez-la.`
      : `La table ${t.table ?? `n° ${t.numero}`} est restée ouverte ${t.minutes} minutes sans aucune commande, puis a été libérée.` });
  if (equipe.rouvertes.nombre > seuils.additionsRouvertes) alertes.push({ sorte: "additions-rouvertes", valeur: equipe.rouvertes.nombre, seuil: seuils.additionsRouvertes,
    message: `${equipe.rouvertes.nombre === 1 ? "Une addition réglée a été rouverte" : `${equipe.rouvertes.nombre} additions réglées ont été rouvertes`} sur la période (${ecrireMontant(equipe.rouvertes.montant)} remboursés). Le détail donne l'heure, l'auteur et la raison.` });

  return { seuils, actions: vues, parServeur: lignes, moyenne, parAuteur: [...auteurs.values()].sort((a, b) => a.nom.localeCompare(b.nom)), tablesSansCommande, alertes };
}

/** Le rapport de la semaine pour le gérant (A43-F9) : court, sans jugement, avec ce qu'il y a à regarder. */
export function ecrireRapport(c: Controle, o: { etablissement: string; du: string; au: string; lien: string }): { sujet: string; corps: string } {
  const jour = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`, compte = (x: Compte, un: string, plusieurs: string) => `${x.nombre} ${x.nombre > 1 ? plusieurs : un} (${ecrireMontant(x.montant)})`;
  const lignes = [`Bonjour,`, ``, `Voici le suivi de la semaine du ${jour(o.du)} au ${jour(o.au)} pour ${o.etablissement}.`, ``,
    `Sur ${c.moyenne.additions} ${c.moyenne.additions > 1 ? "additions" : "addition"} et ${ecrireMontant(c.moyenne.chiffre)} de ventes : ${compte(c.moyenne.annulations, "annulation", "annulations")}, ${compte(c.moyenne.remises, "remise", "remises")}, ${compte(c.moyenne.offerts, "plat offert", "plats offerts")}, ${compte(c.moyenne.rouvertes, "addition rouverte", "additions rouvertes")}.`, ``];
  if (c.alertes.length) lignes.push(c.alertes.length === 1 ? `Un point sort de l'ordinaire :` : `${c.alertes.length} points sortent de l'ordinaire :`, ...c.alertes.slice(0, 8).map((a) => `- ${a.message}`), ...(c.alertes.length > 8 ? [`- Et ${c.alertes.length - 8} autres, à lire dans Feedy.`] : []));
  else lignes.push(`Rien ne sort de l'ordinaire cette semaine.`);
  lignes.push(``, `Le détail de chaque geste, avec son heure, son auteur et sa raison :`, o.lien, ``, `Ces chiffres signalent des écarts. Ils ne disent pas pourquoi : regardez le détail avant d'en parler à l'équipe.`);
  return { sujet: c.alertes.length ? `Contrôle de la semaine : ${c.alertes.length} ${c.alertes.length > 1 ? "points" : "point"} à regarder` : `Contrôle de la semaine : rien à signaler`, corps: lignes.join("\n") };
}
