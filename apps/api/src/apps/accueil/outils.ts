/** Ce que les services de l'accueil ont en commun. */
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import { introuvable } from "../../socle/erreurs.js";
import { accesPublics } from "./schema.js";

export const APPS = {
  clients: { cle: "clients", nom: "Le fichier Clients" }, reservations: { cle: "reservations", nom: "L'app Réservations" }, file: { cle: "file-d-attente", nom: "La File d'attente" },
};
export interface Lieu { compteId: string; etablissementId: string }

/** L'établissement que désigne un identifiant public. Un identifiant inconnu ne dit rien de plus. */
export async function lieuPublic(base: Base, jeton: string): Promise<Lieu> {
  const r = await base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id FROM etablissement_public(${jeton})`));
  const l = r.rows[0] as { compte_id: string; etablissement_id: string } | undefined;
  if (!l) throw introuvable("Cette page");
  return { compteId: l.compte_id, etablissementId: l.etablissement_id };
}
/** Côté clients : pas de compte. Ouvre une transaction dans l'établissement de l'identifiant public, si l'app y est active. */
export async function enPublic<T>(base: Base, jeton: string, app: { cle: string; nom: string }, fn: (tx: Tx, l: Lieu) => Promise<T>): Promise<T> {
  const l = await lieuPublic(base, jeton);
  return base.pourCompte(l.compteId, async (tx) => { await exigerAppActive(tx, l.etablissementId, app.cle, app.nom); return fn(tx, l); });
}
/** L'identifiant public de l'établissement, créé la première fois qu'on le demande. */
export async function identifiantPublic(tx: Tx, l: Lieu): Promise<string> {
  await tx.insert(accesPublics).values({ compteId: l.compteId, etablissementId: l.etablissementId, jeton: randomBytes(9).toString("base64url") }).onConflictDoNothing();
  const [a] = await tx.select({ jeton: accesPublics.jeton }).from(accesPublics).where(eq(accesPublics.etablissementId, l.etablissementId));
  return a!.jeton;
}
/** L'heure qu'il est dans l'établissement, rapportée à un jour : « maintenant » compte les minutes depuis minuit de ce jour-là (négatif s'il est à venir). */
export async function momentDans(tx: Tx, etablissementId: string, date?: string): Promise<{ aujourdhui: string; jour: number; maintenant: number; dansJours: number; heure: string }> {
  const d = date ? sql`${date}::date` : sql`(now() AT TIME ZONE fuseau)::date`;
  const r = await tx.execute(sql`SELECT (now() AT TIME ZONE fuseau)::date::text AS aujourdhui, extract(isodow FROM ${d})::int AS jour, to_char(now() AT TIME ZONE fuseau, 'HH24:MI') AS heure,
    floor(extract(epoch FROM (now() AT TIME ZONE fuseau) - (${d})::timestamp) / 60)::int AS maintenant, (${d} - (now() AT TIME ZONE fuseau)::date)::int AS dans_jours
    FROM etablissements WHERE id = ${etablissementId}::uuid`);
  const x = r.rows[0] as { aujourdhui: string; jour: number; maintenant: number; dans_jours: number; heure: string } | undefined;
  if (!x) throw introuvable("Cet établissement");
  return { aujourdhui: x.aujourdhui, jour: x.jour, maintenant: x.maintenant, dansJours: x.dans_jours, heure: x.heure };
}
/** Un nom saisi, nettoyé et limité. */
export const texte = (x: string | null | undefined, max: number): string | null => (x ?? "").trim().slice(0, max) || null;
