/** Les horaires d'ouverture d'un établissement et ses fermetures exceptionnelles. Aucune base de données ici. */

/** Pour chaque jour (1 = lundi … 7 = dimanche), les services : [["12:00","14:30"],["19:00","22:30"]]. Un jour absent ou vide est fermé. */
export type Horaires = Record<string, [string, string][]>;
export interface Fermeture { du: string; au: string; raison?: string }

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/, DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Dit ce qui ne va pas dans des horaires saisis, ou rien si tout est bon. */
export function verifierHoraires(h: unknown, fermetures: unknown): string | null {
  if (h !== undefined) {
    if (typeof h !== "object" || h === null || Array.isArray(h)) return "Les horaires sont mal formés.";
    for (const [jour, services] of Object.entries(h)) {
      if (!/^[1-7]$/.test(jour) || !Array.isArray(services)) return "Les horaires sont mal formés.";
      let fin = "";
      for (const s of services) {
        if (!Array.isArray(s) || s.length !== 2 || !HEURE.test(s[0]) || !HEURE.test(s[1])) return "Indiquez les heures sous la forme 12:00.";
        if (s[0] >= s[1]) return "Un service doit finir après avoir commencé.";
        if (s[0] < fin) return "Deux services d'un même jour se chevauchent.";
        fin = s[1];
      }
    }
  }
  if (fermetures !== undefined) {
    if (!Array.isArray(fermetures)) return "Les fermetures sont mal formées.";
    for (const f of fermetures) if (!f || !DATE.test(f.du) || !DATE.test(f.au) || f.du > f.au) return "Une fermeture a une date de début et une date de fin, dans cet ordre.";
  }
  return null;
}

/** L'établissement est-il ouvert à ce moment ? Sans horaires saisis, on ne dit rien (null) : mieux vaut se taire que se tromper. */
export function ouverture(h: Horaires | undefined, fermetures: Fermeture[] | undefined, m: { date: string; jour: number; heure: string }): { ouvert: boolean; raison: string | null; jusqua: string | null } | null {
  const fermeture = (fermetures ?? []).find((f) => f.du <= m.date && m.date <= f.au);
  if (fermeture) return { ouvert: false, raison: fermeture.raison?.trim() || "Fermeture exceptionnelle", jusqua: fermeture.au };
  if (!h || !Object.keys(h).length) return null;
  const service = (h[String(m.jour)] ?? []).find(([de, a]) => de <= m.heure && m.heure < a);
  return service ? { ouvert: true, raison: null, jusqua: service[1] } : { ouvert: false, raison: null, jusqua: null };
}
