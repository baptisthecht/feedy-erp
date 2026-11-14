/**
 * Le prestataire de paiement. Feedy ne voit ni ne garde aucun numéro de carte (exigence G-44) : il demande un paiement,
 * le client paie chez le prestataire, et Feedy lui demande si c'est fait.
 * Stripe (décidé le 14 nov. 2026) se branchera ici ; il faut ses clés pour l'écrire et le vérifier. En attendant, un prestataire simulé.
 */
import { randomBytes } from "node:crypto";

export interface Prestataire {
  nom: string;
  /** Prépare un paiement. Le « secret » part sur le téléphone du client, qui paie chez le prestataire. */
  creer(p: { montant: number; monnaie: string; description: string }): Promise<{ reference: string; secret: string }>;
  statut(reference: string): Promise<"reussi" | "echoue" | "en-cours">;
}

/** Pour le développement et les tests : aucun argent ne bouge. */
export class PrestataireSimule implements Prestataire {
  nom = "simule";
  private readonly etats = new Map<string, "reussi" | "echoue" | "en-cours">();
  async creer() {
    const reference = `sim_${randomBytes(8).toString("hex")}`;
    this.etats.set(reference, "en-cours");
    return { reference, secret: `secret_${reference}` };
  }
  async statut(reference: string) { return this.etats.get(reference) ?? "echoue"; }
  /** Simule ce que fait le client chez le prestataire. */
  decider(reference: string, resultat: "reussi" | "echoue") { this.etats.set(reference, resultat); }
}
