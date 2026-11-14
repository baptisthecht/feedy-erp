/** Le calcul des Marques virtuelles (A47) : l'enseigne est-elle ouverte, quel nom et quel prix pour un plat. Aucune base de données ici. */
import { type Fermeture, type Horaires, ouverture } from "@feedy/core";
import { calculerChiffres, type CommandeLue, type Reperes } from "../gestion/chiffres.calcul.js";
import type { Moment, Periode } from "../gestion/periode.js";

/** L'enseigne est-elle ouverte à ce moment ? Sans horaires saisis, elle l'est toujours. Ses horaires sont les siens : ceux de l'établissement ne la concernent pas. */
export function enseigneOuverte(horaires: Horaires | null | undefined, m: Moment, fermetures?: Fermeture[]): { ouverte: boolean; jusqua: string | null } {
  const o = ouverture(horaires ?? undefined, fermetures, { date: m.date, jour: m.jour, heure: m.hhmm });
  return o === null ? { ouverte: true, jusqua: null } : { ouverte: o.ouvert, jusqua: o.jusqua };
}

export interface PlatDeLEnseigne { platId: string; nom: string; prix: number; ordre: number }
export interface PlatCarteVu { id: string; nom: string; commandable: boolean; etat: string; ruptures: { nom: string }[] }
export interface LigneDeLEnseigne extends PlatDeLEnseigne { nomDansLaCarte: string; disponible: boolean; raison: string | null }

/**
 * La carte d'une enseigne : les plats choisis, avec leur nom et leur prix dans l'enseigne. Un plat épuisé, en rupture d'ingrédient ou hors horaire y est indisponible comme partout ailleurs
 * (l'enseigne partage le stock et la cuisine, règle A47-R1) ; un plat supprimé de la carte n'y figure plus.
 */
export function carteDeLEnseigne(choix: PlatDeLEnseigne[], carte: PlatCarteVu[]): LigneDeLEnseigne[] {
  const vus = new Map(carte.map((p) => [p.id, p]));
  return [...choix].sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, "fr")).flatMap((c) => {
    const v = vus.get(c.platId);
    if (!v || v.etat === "masque") return [];
    const raison = v.commandable ? null : v.etat === "epuise" ? "Épuisé aujourd'hui." : v.ruptures.length ? `${v.ruptures.map((r) => r.nom.toLowerCase()).join(", ")} en rupture.` : v.etat === "hors-horaire" ? "Hors de ses horaires." : "Indisponible.";
    return [{ ...c, nomDansLaCarte: v.nom, disponible: v.commandable, raison }];
  });
}


export interface ChiffresEnseigne { enseigne: string; commandes: number; ttc: number; ht: number; tva: number; ticketMoyen: number | null }
/**
 * Les chiffres ventilés par enseigne (règle A47-R2) : la comptabilité reste celle du restaurant, le total des enseignes plus le reste est exactement le chiffre du restaurant.
 * Une enseigne sans commande figure avec des zéros ; un nom qu'on retrouve sur des commandes mais qui n'est plus une enseigne (renommée) garde sa ligne.
 */
export function parEnseigne(cmds: (CommandeLue & { enseigne: string | null })[], noms: string[], o: Reperes & { periode: Periode }) {
  const ligne = (nom: string, l: CommandeLue[]): ChiffresEnseigne => {
    const r = calculerChiffres(l, o).resume;
    return { enseigne: nom, commandes: r.additions, ttc: r.total.ttc, ht: r.total.ht, tva: r.total.tva, ticketMoyen: r.ticketMoyen.parAddition?.ttc ?? null };
  };
  const tous = [...new Set([...noms, ...cmds.flatMap((c) => (c.enseigne ? [c.enseigne] : []))])].sort((a, b) => a.localeCompare(b, "fr"));
  const enseignes = tous.map((n) => ligne(n, cmds.filter((c) => c.enseigne === n)));
  const autres = ligne("Sans enseigne", cmds.filter((c) => !c.enseigne)), restaurant = ligne("Restaurant", cmds);
  return { enseignes, sansEnseigne: autres, restaurant };
}
