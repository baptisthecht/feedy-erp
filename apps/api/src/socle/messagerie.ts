/**
 * Le moteur de notifications (M8), pour commencer : écrire un message dans la même transaction que le changement,
 * puis l'envoyer. Le transport réel (e-mail, SMS) se branche ici ; en développement, les messages s'affichent dans la console.
 */
import { sql } from "drizzle-orm";
import type { Base, Tx } from "./base/base.js";

export interface Message { canal: "email" | "sms"; destinataire: string; expediteur: string; sujet: string; corps: string }
export interface Transport { envoyer(m: Message): Promise<void> }

/** En développement : aucun message ne part, on les lit dans la console. */
export class TransportConsole implements Transport {
  async envoyer(m: Message) { console.log(`\n--- ${m.canal} à ${m.destinataire}, de la part de ${m.expediteur} ---\n${m.sujet}\n\n${m.corps}\n---`); }
}
/** Pour les tests : garde les messages envoyés. */
export class TransportMemoire implements Transport {
  readonly envoyes: Message[] = [];
  async envoyer(m: Message) { this.envoyes.push(m); }
  dernier(destinataire: string): Message | undefined { return [...this.envoyes].reverse().find((m) => m.destinataire === destinataire); }
}

export class Messagerie {
  constructor(private readonly base: Base, private readonly transport: Transport) {}

  /** Écrit un message à envoyer. S'il est écrit dans une transaction qui échoue, il ne part pas. */
  async ecrire(tx: Tx, m: Message & { modele: string; compteId?: string | null }): Promise<void> {
    await tx.execute(sql`INSERT INTO messages (compte_id, canal, destinataire, expediteur, sujet, corps, modele) VALUES (${m.compteId ?? null}, ${m.canal}, ${m.destinataire}, ${m.expediteur}, ${m.sujet}, ${m.corps}, ${m.modele})`);
  }
  /** Envoie ce qui attend. Un envoi raté est réessayé, cinq fois au plus, et son résultat est gardé (exigence G-91). */
  async envoyer(limite = 50): Promise<{ envoyes: number; echecs: number }> {
    let envoyes = 0, echecs = 0;
    await this.base.horsCompte(async (tx) => {
      const r = await tx.execute(sql`SELECT * FROM messages_a_envoyer(${limite})`);
      for (const m of r.rows as unknown as (Message & { id: string })[]) {
        let erreur: string | null = null;
        try { await this.transport.envoyer(m); envoyes++; } catch (e) { erreur = String((e as Error).message).slice(0, 500); echecs++; }
        await tx.execute(sql`SELECT message_traite(${m.id}::bigint, ${erreur})`);
      }
    });
    return { envoyes, echecs };
  }
}

// ---------- Les textes. Ton : vouvoiement, phrases simples, dire quoi faire ensuite (docs/TON.md).
export const MODELES = {
  invitation: (p: { nom: string; restaurant: string; role: string; lien: string }) => ({
    sujet: `${p.restaurant} vous invite sur Feedy`,
    corps: `Bonjour ${p.nom},\n\n${p.restaurant} vous a ajouté à son équipe, avec le rôle « ${p.role} ».\n\nPour commencer, choisissez votre mot de passe :\n${p.lien}\n\nCe lien est valable 7 jours et ne sert qu'une fois. Si vous n'attendiez pas cette invitation, vous pouvez ignorer ce message.`,
  }),
  motDePasse: (p: { nom: string; lien: string }) => ({
    sujet: "Choisissez un nouveau mot de passe",
    corps: `Bonjour ${p.nom},\n\nVous avez demandé un nouveau mot de passe pour Feedy. Choisissez-le ici :\n${p.lien}\n\nCe lien est valable 1 heure et ne sert qu'une fois. Si vous n'avez rien demandé, ignorez ce message : votre mot de passe actuel reste valable.`,
  }),
};
