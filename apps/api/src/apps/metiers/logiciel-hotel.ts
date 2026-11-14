/**
 * La liaison avec le logiciel de l'hôtel (A48-F6). Aucun logiciel d'hôtel n'est branché : c'est à trancher avec le restaurant (cahier des charges, « À trancher »).
 * Ce fichier dit ce que Feedy attend d'un logiciel d'hôtel, et donne une implémentation simulée pour le développement et les tests.
 */
export interface LigneNote { chambre: string; sejourId: string; /** Identifiant stable : renvoyer la même ligne ne la compte pas deux fois. */ reference: string; libelle: string; montant: number; monnaie: string; le: Date }

export interface LogicielHotel {
  nom: string;
  /** Envoie une ligne sur la note d'une chambre. Rend la référence que le logiciel a donnée. Refuse (lève une erreur) si la chambre est inconnue ou la note fermée. */
  envoyerLigne(l: LigneNote): Promise<{ reference: string }>;
}

/** Pour le développement et les tests : les lignes restent en mémoire, par chambre. */
export class LogicielHotelSimule implements LogicielHotel {
  nom = "simule";
  readonly notes = new Map<string, LigneNote[]>();
  /** Pour simuler un logiciel qui ne répond pas. */
  enPanne = false;
  async envoyerLigne(l: LigneNote) {
    if (this.enPanne) throw new Error("Le logiciel de l'hôtel ne répond pas.");
    const note = this.notes.get(l.chambre) ?? [];
    if (!note.some((x) => x.reference === l.reference)) note.push(l);
    this.notes.set(l.chambre, note);
    return { reference: `hot_${l.reference.slice(0, 8)}` };
  }
  note(chambre: string): LigneNote[] { return this.notes.get(chambre) ?? []; }
}
