/** Reconnaître une personne à son e-mail ou à son téléphone, quelle que soit la façon dont elle les a écrits. Aucune base de données ici. */

/** L'indicatif des pays où un numéro écrit « 0475… » doit être compris. */
const INDICATIFS: Record<string, string> = { BE: "32", FR: "33", LU: "352", CH: "41", NL: "31", DE: "49", ES: "34", IT: "39", PT: "351", GB: "44" };

/** L'e-mail en minuscules, sans espaces autour. Rend null s'il est vide ou mal formé. */
export function normaliserEmail(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/**
 * Le téléphone sous une seule forme, « +32475123456 » : « 0475 12 34 56 », « 0032 475 12 34 56 » et « +32 (0)475/12.34.56 » désignent la même personne.
 * Un numéro écrit sans indicatif prend celui du pays de l'établissement. Rend null s'il est vide ou mal formé.
 */
export function normaliserTelephone(telephone: string | null | undefined, pays: string): string | null {
  let t = (telephone ?? "").replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
  if (!t) return null;
  if (t.startsWith("00")) t = `+${t.slice(2)}`;
  else if (t.startsWith("0") && INDICATIFS[pays]) t = `+${INDICATIFS[pays]}${t.slice(1)}`;
  return /^\+?\d{8,15}$/.test(t) ? t : null;
}

/** Ce qu'on a saisi contient-il quelque chose ? Sert à distinguer « rien donné » de « mal écrit ». */
export const rempli = (x: string | null | undefined): x is string => !!x && !!x.trim();
