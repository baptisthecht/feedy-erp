/**
 * L'envoi réel d'un message automatique passe par cette petite interface : une implémentation `fetch` pour le serveur, une implémentation en mémoire pour les tests.
 * Un envoi réussit quand l'adresse répond par un code 2xx ; tout le reste est un échec.
 */
export interface Envoi { url: string; corps: string; entetes: Record<string, string> }
export interface Expediteur {
  envoyer(e: Envoi): Promise<{ statut: number }>;
}

/** L'envoi réel : un POST, dix secondes au plus, aucune redirection suivie (une redirection pourrait mener vers une adresse locale). */
export class ExpediteurFetch implements Expediteur {
  constructor(private readonly delaiMs = 10_000) {}
  async envoyer(e: Envoi): Promise<{ statut: number }> {
    const r = await fetch(e.url, { method: "POST", headers: { "content-type": "application/json", ...e.entetes }, body: e.corps, redirect: "manual", signal: AbortSignal.timeout(this.delaiMs) });
    return { statut: r.status };
  }
}

/** Pour les tests et le développement : rien ne part, tout est gardé. `repondre` règle ce que chaque adresse répond (un code, ou une erreur réseau). */
export class ExpediteurMemoire implements Expediteur {
  readonly envois: Envoi[] = [];
  private readonly reponses = new Map<string, number | Error>();
  repondre(url: string, reponse: number | Error) { this.reponses.set(url, reponse); }
  async envoyer(e: Envoi): Promise<{ statut: number }> {
    this.envois.push(e);
    const r = this.reponses.get(e.url) ?? 200;
    if (r instanceof Error) throw r;
    return { statut: r };
  }
}
