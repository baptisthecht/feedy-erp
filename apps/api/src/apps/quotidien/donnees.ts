/** Ce que les apps du quotidien lisent dans la base : les ventes passées (par les Chiffres), les réservations, les achats reçus. Aucune règle ici. */
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import type { Tx } from "../../socle/base/base.js";
import { membres, utilisateurs } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { reservations } from "../accueil/schema.js";
import { instant, jourLocal } from "../equipe/temps.js";
import type { Chiffres } from "../gestion/chiffres.js";
import type { Etablissement } from "../gestion/lecture.js";
import { ajouterJours } from "../gestion/periode.js";
import { commandesAchat, lignesAchat } from "../stocks/schema.js";
import { HISTORIQUE_MINIMUM, type JourVendu } from "./previsions.calcul.js";

/** Les ventes des douze dernières semaines, jour par jour, telles que les Chiffres les comptent : un chiffre est le même partout. */
export async function historiqueVentes(tx: Tx, chiffres: Chiffres, etab: Etablissement, aujourdhui: string, maintenant: Date): Promise<JourVendu[]> {
  const periode = { du: ajouterJours(aujourdhui, -HISTORIQUE_MINIMUM.fenetreJours), au: ajouterJours(aujourdhui, -1) };
  const { chiffres: c } = await chiffres.calculer(tx, etab, periode, maintenant);
  return c.parJour.map((j) => ({ jour: j.jour, couverts: j.couverts, ca: j.ttc, additions: j.additions }));
}

/** Les couverts réservés, par jour du restaurant. Une réservation annulée, absente ou en attente de confirmation ne compte pas. */
export async function reservationsParJour(tx: Tx, etab: Etablissement, du: string, au: string): Promise<Map<string, number>> {
  const rs = await tx.select({ debut: reservations.debut, couverts: reservations.couverts }).from(reservations)
    .where(and(eq(reservations.etablissementId, etab.id), inArray(reservations.etat, ["confirmee", "arrivee"]),
      gte(reservations.debut, instant(du, "00:00", etab.fuseau)), lt(reservations.debut, instant(ajouterJours(au, 1), "00:00", etab.fuseau))));
  const m = new Map<string, number>();
  for (const r of rs) { const j = jourLocal(r.debut, etab.fuseau); m.set(j, (m.get(j) ?? 0) + r.couverts); }
  return m;
}

export interface AchatRecu { commandeId: string; numero: number; fournisseurId: string; recueLe: Date; total: number; facture: { numero: string; date: string | null; montant: number | null } | null }
/** Les livraisons reçues pendant la période (jours du restaurant), valorisées au prix reçu, hors taxes : c'est ce que les Achats appellent le total reçu. */
export async function achatsRecus(tx: Tx, etab: Etablissement, du: string, au: string): Promise<AchatRecu[]> {
  const cs = await tx.select().from(commandesAchat).where(and(eq(commandesAchat.etablissementId, etab.id), eq(commandesAchat.etat, "recue"),
    gte(commandesAchat.recueLe, instant(du, "00:00", etab.fuseau)), lt(commandesAchat.recueLe, instant(ajouterJours(au, 1), "00:00", etab.fuseau)))).orderBy(commandesAchat.recueLe);
  if (!cs.length) return [];
  const ls = await tx.select().from(lignesAchat).where(inArray(lignesAchat.commandeId, cs.map((c) => c.id)));
  return cs.map((c) => ({ commandeId: c.id, numero: c.numero, fournisseurId: c.fournisseurId, recueLe: c.recueLe!,
    total: ls.filter((l) => l.commandeId === c.id).reduce((s, l) => s + (l.recue ?? 0) * (l.prixRecu ?? l.prix), 0),
    facture: c.factureNumero ? { numero: c.factureNumero, date: c.factureDate, montant: c.factureMontant } : null }));
}

/** Qui est qui, pour signer : le nom du membre au moment où il agit, gardé avec l'action. */
export async function nomDe(tx: Tx, ctx: Contexte): Promise<string> {
  const [m] = await tx.select({ nom: utilisateurs.nom }).from(membres).innerJoin(utilisateurs, eq(utilisateurs.id, membres.utilisateurId)).where(eq(membres.id, ctx.membreId));
  return m?.nom ?? "Inconnu";
}
