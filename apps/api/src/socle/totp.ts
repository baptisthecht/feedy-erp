/** Les codes à six chiffres des applis d'authentification (TOTP, RFC 6238), sans dépendance. */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function nouveauSecret(): string {
  let bits = "";
  for (const o of randomBytes(20)) bits += o.toString(2).padStart(8, "0");
  return (bits.match(/.{5}/g) ?? []).map((b) => ALPHABET[parseInt(b, 2)]).join("");
}
function octets(secret: string): Buffer {
  const bits = [...secret.replace(/=+$/, "").toUpperCase()].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}
/** Le code valable pendant la tranche de 30 secondes donnée. */
export function codeDe(secret: string, tranche: number): string {
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(tranche));
  const h = createHmac("sha1", octets(secret)).update(compteur).digest();
  const d = h[h.length - 1]! & 0xf;
  return (((h[d]! & 0x7f) << 24 | h[d + 1]! << 16 | h[d + 2]! << 8 | h[d + 3]!) % 1_000_000).toString().padStart(6, "0");
}
export const trancheDe = (date = new Date()) => Math.floor(date.getTime() / 30000);
/**
 * Vérifie un code. On accepte la tranche d'avant et celle d'après (une horloge de téléphone n'est jamais exacte),
 * et on rend la tranche utilisée : un code qui a déjà servi ne ressert pas.
 */
export function verifierCode(secret: string, code: string, date = new Date()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const t = trancheDe(date);
  for (const x of [t, t - 1, t + 1]) if (timingSafeEqual(Buffer.from(codeDe(secret, x)), Buffer.from(code))) return x;
  return null;
}
/** L'adresse que lit l'appli d'authentification (à montrer en code QR). */
export const adresseTotp = (secret: string, email: string) => `otpauth://totp/Feedy:${encodeURIComponent(email)}?secret=${secret}&issuer=Feedy&digits=6&period=30`;
