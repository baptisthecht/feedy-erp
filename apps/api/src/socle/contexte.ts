/** Qui agit, dans quel compte, avec quels droits. Tout service du socle le reçoit. */
export interface Contexte {
  utilisateurId: string;
  compteId: string;
  membreId: string;
  roleId: string;
  /** « gerant » a tous les droits, toujours. */
  roleCle: string | null;
  droits: ReadonlySet<string>;
  /** Les établissements que la personne peut voir. */
  etablissements: ReadonlySet<string>;
}
