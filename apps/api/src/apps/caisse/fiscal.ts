/**
 * Le point d'extension fiscal de la Caisse (A05-F4).
 * LA CAISSE N'EST PAS CERTIFIÉE. La certification (boîte noire belge, NF525 en France) demande du matériel et un organisme certificateur :
 * elle ne se fait pas dans ce code. Un vrai module (un par pays) se branche ici en implémentant `ModuleFiscal` ;
 * en attendant, `AucunModuleFiscal` marque chaque ticket et chaque clôture « non certifié », et la caisse le dit dans toutes ses réponses.
 */
export interface Certification {
  certifie: boolean;
  /** Le module qui a signé : « aucun » tant qu'aucun module n'est branché. */
  module: string;
  /** Ce que le module a rendu (signature, numéro de la boîte noire…) ; vide sans module. */
  signature: string | null;
  /** Ce que la caisse doit afficher quand elle n'est pas certifiée. */
  avertissement: string | null;
}
export interface PourSigner { sorte: string; numero: number; total: number; empreinte: string; pays: string; emisLe: Date }
export interface PourCloturer { numero: number; journee: string; total: number; cumul: number; empreinte: string; pays: string }

export interface ModuleFiscal {
  readonly nom: string;
  /** Signe un ticket au moment où il est émis (dans la même transaction : s'il échoue, le ticket n'existe pas). */
  signerTicket(t: PourSigner): Promise<Certification>;
  /** Clôture une journée (ticket Z) auprès de l'organisme ou de la boîte noire du pays. */
  cloturerJournee(z: PourCloturer): Promise<Certification>;
}

export const AVERTISSEMENT_NON_CERTIFIE = "Cette caisse n'est pas certifiée (boîte noire belge, NF525 en France). Ses tickets n'ont pas de valeur fiscale : n'en faites pas votre caisse légale tant que la certification n'est pas faite.";

export class AucunModuleFiscal implements ModuleFiscal {
  readonly nom = "aucun";
  private readonly non = (): Certification => ({ certifie: false, module: "aucun", signature: null, avertissement: AVERTISSEMENT_NON_CERTIFIE });
  async signerTicket(): Promise<Certification> { return this.non(); }
  async cloturerJournee(): Promise<Certification> { return this.non(); }
}
/** Ce que chaque réponse de la caisse ajoute : l'état de certification, toujours visible. */
export const CONFORMITE = { certifie: false, avertissement: AVERTISSEMENT_NON_CERTIFIE } as const;
