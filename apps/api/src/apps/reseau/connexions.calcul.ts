/** Le calcul des Connexions (A52) : signer un message automatique, décider des reprises, juger une adresse. Aucune base de données ici. */
import { createHmac, timingSafeEqual } from "node:crypto";

/** La signature d'un envoi : HMAC-SHA256 de « horodatage.corps » avec le secret de l'abonnement. En-tête : « t=1731583200,v1=… ». */
export function signer(secret: string, corps: string, t: number): string {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${corps}`).digest("hex")}`;
}
/** Ce que fait celui qui reçoit : refaire la signature et la comparer, en refusant un message trop ancien (rejeu). */
export function verifierSignature(secret: string, corps: string, entete: string, o: { maintenant?: number; tolerance?: number } = {}): boolean {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(entete);
  if (!m) return false;
  const t = Number(m[1]), maintenant = o.maintenant ?? Math.floor(Date.now() / 1000);
  if (Math.abs(maintenant - t) > (o.tolerance ?? 300)) return false;
  const attendu = Buffer.from(signer(secret, corps, t).slice(-64), "hex"), recu = Buffer.from(m[2]!, "hex");
  return attendu.length === recu.length && timingSafeEqual(attendu, recu);
}

/** Un envoi est tenté cinq fois au plus, de plus en plus espacées. */
export const MAX_TENTATIVES = 5;
export const DELAIS_MINUTES = [1, 5, 30, 120];
/** Au bout de dix échecs d'affilée, sans aucun succès entre eux, l'abonnement est arrêté : l'adresse ne répond plus, on cesse d'insister. */
export const ARRET_APRES = 10;

export interface Decision { abandonner: boolean; arreter: boolean; prochaineDansMinutes: number | null }
/** Que faire après un échec ? `tentatives` : combien d'essais a eu cet envoi, celui-ci compris ; `echecsConsecutifs` : les échecs de l'abonnement, celui-ci compris. */
export function apresEchec(tentatives: number, echecsConsecutifs: number): Decision {
  const arreter = echecsConsecutifs >= ARRET_APRES, abandonner = arreter || tentatives >= MAX_TENTATIVES;
  return { abandonner, arreter, prochaineDansMinutes: abandonner ? null : DELAIS_MINUTES[Math.min(tentatives, DELAIS_MINUTES.length) - 1]! };
}

/** L'abonnement veut-il ce type d'événement ? */
export const veut = (types: string[], type: string): boolean => types.includes(type);

/**
 * Une adresse de message automatique : en https, vers un nom public. On refuse les adresses locales ou privées (l'adresse de la machine, du réseau interne, du fournisseur d'hébergement),
 * pour qu'un abonnement ne serve pas à interroger l'intérieur du serveur. Limite : on juge le nom écrit, pas ce qu'il devient après résolution (un nom public peut pointer vers l'intérieur).
 */
export function urlAutorisee(texte: string, o: { local?: boolean } = {}): string | null {
  let u: URL;
  try { u = new URL(texte); } catch { return "Cette adresse n'est pas valide. Écrivez-la en entier, par exemple https://exemple.fr/feedy."; }
  if (u.username || u.password) return "L'adresse ne doit pas contenir d'identifiant ni de mot de passe : le message est signé.";
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const prive = h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h) || h.startsWith("::ffff:")
    || /^(0|10|127)\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || !h.includes(".") && !h.includes(":");
  if (prive && !o.local) return "Cette adresse est locale ou privée : indiquez une adresse publique.";
  if (u.protocol !== "https:" && !(o.local && u.protocol === "http:")) return "L'adresse doit commencer par https://.";
  return null;
}

/** Le message qui part : un texte JSON, figé à la mise en file (la signature porte sur ce texte exact). */
export function corpsDe(e: { id: number; type: string; etablissementId: string | null; creeLe: Date; donnees: Record<string, unknown> }): string {
  return JSON.stringify({ id: e.id, type: e.type, etablissementId: e.etablissementId, creeLe: e.creeLe.toISOString(), donnees: e.donnees });
}
