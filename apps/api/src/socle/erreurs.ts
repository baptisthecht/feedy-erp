/** Les refus du logiciel. Chaque message dit ce qui s'est passé et, quand c'est possible, quoi faire (exigence G-67). */
export class Refus extends Error {
  constructor(readonly statut: 400 | 401 | 403 | 404 | 409, readonly code: string, message: string, readonly detail?: Record<string, unknown>) {
    super(message);
  }
}
export const invalide = (code: string, message: string, detail?: Record<string, unknown>) => new Refus(400, code, message, detail);
export const nonConnecte = (message = "Connectez-vous pour continuer.") => new Refus(401, "non-connecte", message);
export const interdit = (droit: string) => new Refus(403, "droit-manquant", "Votre rôle ne permet pas cette action. Demandez-la à un responsable.", { droit });
export const introuvable = (quoi: string) => new Refus(404, "introuvable", `${quoi} est introuvable.`);
export const conflit = (code: string, message: string, detail?: Record<string, unknown>) => new Refus(409, code, message, detail);

/** Le code d'erreur de PostgreSQL, que la bibliothèque l'ait emballé ou non. */
export function codePg(e: unknown): string | undefined {
  const x = e as { code?: string; cause?: { code?: string } };
  return x?.cause?.code ?? x?.code;
}
