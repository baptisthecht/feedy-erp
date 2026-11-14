/**
 * Ce que le pays demande pour le travail : repos, durées, enregistrement du temps, documents à l'embauche (pack pays, A53).
 * ATTENTION : ces valeurs sont écrites de bonne foi, volontairement prudentes, et sont À FAIRE VALIDER PAR UN JURISTE de chaque pays
 * avant tout usage réel. Elles ne servent qu'à prévenir (une alerte ne bloque jamais), pas à décider à la place du gérant.
 */
export interface ReglesTravail {
  pays: string;
  /** Repos entre deux journées de travail, en minutes. */
  reposEntreJournees: number;
  /** Durée de travail au-delà de laquelle on prévient, par jour et par semaine, en minutes. */
  maxJour: number;
  maxSemaine: number;
  /** Au-delà, les heures de la semaine comptent comme supplémentaires (quand le contrat ne dit rien). */
  seuilHeuresSup: number;
  /** Ce que le pays demande pour l'enregistrement du temps de travail (règle A28-R2). */
  enregistrement: { obligatoire: boolean; conservationAnnees: number; detail: string };
  /** Les documents à réunir à l'arrivée d'un employé. */
  documents: { cle: string; nom: string }[];
  avertissement: string;
}

const AVERTISSEMENT = "Ces règles sont données à titre indicatif et sont à faire valider par un juriste. Votre convention ou vos contrats peuvent prévoir autre chose.";
const H = 60;
const REGLES: Record<string, Omit<ReglesTravail, "pays" | "avertissement">> = {
  BE: {
    reposEntreJournees: 11 * H, maxJour: 9 * H, maxSemaine: 40 * H, seuilHeuresSup: 38 * H,
    enregistrement: { obligatoire: true, conservationAnnees: 5, detail: "Chaque prestation doit pouvoir être justifiée : heure de début, heure de fin, pauses. Gardez les feuilles d'heures cinq ans." },
    documents: [
      { cle: "identite", nom: "Carte d'identité ou titre de séjour" }, { cle: "contrat", nom: "Contrat de travail signé" }, { cle: "dimona", nom: "Déclaration Dimona" },
      { cle: "banque", nom: "Numéro de compte bancaire" }, { cle: "fiscal", nom: "Fiche de renseignements pour le secrétariat social" },
    ],
  },
  FR: {
    reposEntreJournees: 11 * H, maxJour: 10 * H, maxSemaine: 44 * H, seuilHeuresSup: 35 * H,
    enregistrement: { obligatoire: true, conservationAnnees: 3, detail: "L'employeur doit pouvoir montrer le décompte des heures de chaque salarié. Gardez les feuilles d'heures trois ans." },
    documents: [
      { cle: "identite", nom: "Pièce d'identité ou titre de séjour" }, { cle: "contrat", nom: "Contrat de travail signé" }, { cle: "dpae", nom: "Déclaration préalable à l'embauche" },
      { cle: "secu", nom: "Attestation de sécurité sociale" }, { cle: "banque", nom: "Relevé d'identité bancaire" }, { cle: "mutuelle", nom: "Adhésion ou dispense de mutuelle" },
    ],
  },
};

/** Les règles du pays. Un pays inconnu reçoit les plus prudentes (celles de la Belgique). */
export function reglesTravail(pays: string): ReglesTravail {
  const p = pays.toUpperCase();
  return { pays: p, ...(REGLES[p] ?? REGLES.BE!), avertissement: AVERTISSEMENT };
}
