/** Le calcul des Plateformes de livraison (A06) : commission, ce qu'il faut dire aux plateformes, chiffres par plateforme. Aucune base de données ici. */
import { calculerChiffres, type Chiffres, type CommandeLue } from "../gestion/chiffres.calcul.js";
import type { Reperes } from "../gestion/chiffres.calcul.js";
import type { Periode } from "../gestion/periode.js";

/** La commission d'une plateforme sur un montant toutes taxes comprises. `bp` en centièmes de pourcent : 2500 = 25 %. Arrondie au centime. */
export const commission = (ttc: number, bp: number): number => Math.round((ttc * bp) / 10000);

/** Le plat est-il en vente chez la plateforme ? Seulement s'il est commandable en ce moment dans l'établissement : épuisé, en rupture d'ingrédient, hors horaire ou masqué, il n'y est pas. */
export const aVendre = (v: { commandable: boolean } | undefined): boolean => !!v?.commandable;

export interface Souhait { platId: string; aVendre: boolean; publie: boolean | null }
/**
 * Ce qu'il reste à dire à une plateforme : retirer ce qui n'est plus en vente, remettre ce qui l'est de nouveau. `publie` est ce que la plateforme sait déjà (null : on ne lui a encore rien dit).
 * Rien n'est dit à propos d'un plat dont la plateforme est déjà au courant.
 */
export function aDire(souhaits: Souhait[]): { retirer: string[]; remettre: string[] } {
  return { retirer: souhaits.filter((s) => !s.aVendre && s.publie !== false).map((s) => s.platId), remettre: souhaits.filter((s) => s.aVendre && s.publie !== true).map((s) => s.platId) };
}

export interface ChiffresPlateforme {
  plateforme: string; libelle: string; commissionBp: number;
  commandes: number; ttc: number; ht: number; tva: number;
  commission: number;
  /** Ce que le restaurant garde, avant versement : le chiffre moins la commission. Le versement réel n'est pas rapproché (hors périmètre). */
  net: number;
  ticketMoyen: number | null;
}
/** Une commande lue, rangée par son origine (« plateforme:uber-eats ») ou à part. */
export type CommandeOrigine = CommandeLue & { origine: string | null };

/** Les chiffres de chaque plateforme, commission comprise, avec ceux du reste du restaurant. Les chiffres viennent du même calcul que Chiffres (mêmes additions, mêmes remises). */
export function parPlateforme(cmds: CommandeOrigine[], plateformes: { plateforme: string; libelle: string; commissionBp: number }[], o: Reperes & { periode: Periode }) {
  const calcul = (l: CommandeOrigine[]): Chiffres => calculerChiffres(l, o);
  const lignes: ChiffresPlateforme[] = plateformes.map((p) => {
    const r = calcul(cmds.filter((c) => c.origine === `plateforme:${p.plateforme}`)).resume, c = commission(r.total.ttc, p.commissionBp);
    return { plateforme: p.plateforme, libelle: p.libelle, commissionBp: p.commissionBp, commandes: r.additions, ttc: r.total.ttc, ht: r.total.ht, tva: r.total.tva, commission: c, net: r.total.ttc - c, ticketMoyen: r.ticketMoyen.parAddition?.ttc ?? null };
  });
  const autres = calcul(cmds.filter((c) => !c.origine?.startsWith("plateforme:"))).resume;
  return { plateformes: lignes, restaurant: { commandes: autres.additions, ttc: autres.total.ttc, ht: autres.total.ht, tva: autres.total.tva },
    total: { commandes: lignes.reduce((n, l) => n + l.commandes, 0), ttc: lignes.reduce((n, l) => n + l.ttc, 0), commission: lignes.reduce((n, l) => n + l.commission, 0), net: lignes.reduce((n, l) => n + l.net, 0) } };
}
