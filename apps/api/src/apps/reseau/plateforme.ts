/**
 * Une plateforme de livraison, vue de Feedy. Chaque plateforme (Uber Eats, Deliveroo…) s'écrira derrière cette interface, quand son contrat, ses clés et sa validation technique seront obtenus.
 * Aucun connecteur réel n'existe : le seul qui est branché est `PlateformeSimulee`, pour les essais et les tests. Ses réponses le disent (`simulee: true`).
 * Toute méthode peut échouer (la plateforme ne répond plus) : l'appelant le note et continue (règle A06-R3).
 */
export interface Cible { compteId: string; etablissementId: string }
export interface PlatPublie { platId: string; nom: string; description: string; prix: number; enVente: boolean }
export interface CommandeRecue {
  /** Le numéro de la commande chez la plateforme. Une même commande reçue deux fois n'est enregistrée qu'une fois. */
  reference: string;
  client?: { nom?: string; telephone?: string };
  lignes: { platId: string; quantite: number; options?: string[]; note?: string }[];
  /** Ce que la plateforme dit avoir encaissé du client, en centimes : Feedy le garde pour contrôle. */
  total?: number | null;
  /** Une enseigne (marque virtuelle) de l'établissement, quand la commande vise l'une d'elles. */
  enseigneId?: string | null;
}
export interface Plateforme {
  cle: string;
  nom: string;
  simulee: boolean;
  /** Les commandes qui attendent chez la plateforme (pour celles qui s'interrogent plutôt que d'appeler Feedy). */
  relever(c: Cible): Promise<CommandeRecue[]>;
  accepter(c: Cible, reference: string, delaiMinutes: number): Promise<void>;
  refuser(c: Cible, reference: string, raison: string): Promise<void>;
  /** Publie toute la carte de la plateforme : ce qu'elle propose, à quel prix, et ce qui est en vente. */
  publierCarte(c: Cible, carte: PlatPublie[]): Promise<void>;
  retirer(c: Cible, platId: string): Promise<void>;
  remettre(c: Cible, platId: string): Promise<void>;
  mettreEnPause(c: Cible, raison: string): Promise<void>;
  reprendre(c: Cible): Promise<void>;
}

interface EtatSimule { carte: Map<string, PlatPublie>; enPause: boolean; aRelever: CommandeRecue[]; decisions: { reference: string; decision: "acceptee" | "refusee"; delai?: number; raison?: string }[] }

/** Pour le développement et les tests : rien ne part chez personne. `declarerPanne` fait répondre toutes les méthodes par une erreur, comme une plateforme qui ne répond plus. */
export class PlateformeSimulee implements Plateforme {
  readonly cle: string;
  readonly nom = "Plateforme simulée";
  readonly simulee = true;
  private readonly etats = new Map<string, EtatSimule>();
  private panne = false;
  constructor(cle = "simulee") { this.cle = cle; }

  private etat(c: Cible): EtatSimule {
    let x = this.etats.get(c.etablissementId);
    if (!x) this.etats.set(c.etablissementId, x = { carte: new Map(), enPause: false, aRelever: [], decisions: [] });
    return x;
  }
  private joignable() { if (this.panne) throw new Error("La plateforme simulée ne répond pas."); }

  async relever(c: Cible) { this.joignable(); const x = this.etat(c), r = x.aRelever; x.aRelever = []; return r; }
  async accepter(c: Cible, reference: string, delai: number) { this.joignable(); this.etat(c).decisions.push({ reference, decision: "acceptee", delai }); }
  async refuser(c: Cible, reference: string, raison: string) { this.joignable(); this.etat(c).decisions.push({ reference, decision: "refusee", raison }); }
  async publierCarte(c: Cible, carte: PlatPublie[]) { this.joignable(); this.etat(c).carte = new Map(carte.map((p) => [p.platId, { ...p }])); }
  async retirer(c: Cible, platId: string) { this.joignable(); const p = this.etat(c).carte.get(platId); if (p) p.enVente = false; }
  async remettre(c: Cible, platId: string) { this.joignable(); const p = this.etat(c).carte.get(platId); if (p) p.enVente = true; }
  async mettreEnPause() { this.joignable(); /* l'état de pause est lu par `enPause` */ }
  async reprendre() { this.joignable(); }

  // ---------- Pour les essais : ce que ferait la plateforme elle-même
  poser(c: Cible, commande: CommandeRecue) { this.etat(c).aRelever.push(commande); }
  declarerPanne(panne: boolean) { this.panne = panne; }
  /** Ce que la plateforme sait de la carte de l'établissement : ce qui est proposé, et ce qui est en vente. */
  carte(c: Cible): PlatPublie[] { return [...this.etat(c).carte.values()]; }
  enVente(c: Cible, platId: string): boolean | undefined { return this.etat(c).carte.get(platId)?.enVente; }
  decisions(c: Cible) { return this.etat(c).decisions; }
}
