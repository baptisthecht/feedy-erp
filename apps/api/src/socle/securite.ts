import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptP = promisify(scrypt) as (mdp: string, sel: Buffer, taille: number) => Promise<Buffer>;

/** Hache un mot de passe ou un code personnel. On ne garde jamais le texte en clair (exigence G-43). */
export async function hacher(secret: string): Promise<string> {
  const sel = randomBytes(16);
  const cle = await scryptP(secret, sel, 32);
  return `scrypt$${sel.toString("hex")}$${cle.toString("hex")}`;
}
export async function verifier(secret: string, hache: string): Promise<boolean> {
  const [algo, sel, cle] = hache.split("$");
  if (algo !== "scrypt" || !sel || !cle) return false;
  const attendu = Buffer.from(cle, "hex");
  const obtenu = await scryptP(secret, Buffer.from(sel, "hex"), attendu.length);
  return timingSafeEqual(attendu, obtenu);
}
/** Un jeton de session : le texte part chez le client, seule son empreinte est gardée en base. */
export function nouveauJeton(): { jeton: string; empreinte: string } {
  const jeton = randomBytes(32).toString("base64url");
  return { jeton, empreinte: empreinte(jeton) };
}
export const empreinte = (jeton: string) => createHash("sha256").update(jeton).digest("hex");
