/**
 * Le calcul de l'Analyse de la carte (A42). Aucune base de données ici.
 * Chaque plat de la carte est rangé dans un de quatre groupes, d'après sa quantité vendue et sa marge (règle A42-R1).
 * La marge demande le coût du plat, qui vient des Fiches techniques : on le reçoit ici dans « couts », par plat, hors taxes.
 * Un plat sans coût est classé sur ses ventes seules, et le dit (règle A42-R2).
 */
import { ecrireMontant, tvaComprise } from "@feedy/core";
import { estDue } from "../salle/calcul.js";
import type { CommandeLue } from "./chiffres.calcul.js";

export type Groupe = "a-garder" | "a-pousser" | "a-revoir" | "a-retirer";
export const GROUPES: Record<Groupe, string> = { "a-garder": "À garder", "a-pousser": "À pousser", "a-revoir": "À revoir", "a-retirer": "À retirer" };
/** Un plat de la carte. Les prix sont ceux de la carte aujourd'hui, toutes taxes comprises et hors taxes. */
export interface PlatCarte { id: string; nom: string; categorie: string | null; prixTtc: number; prixHt: number; enVente: boolean }
/** Ce qu'un plat a vendu sur une période (Chiffres, « parPlat »). */
export interface Vente { platId: string; quantite: number; ttc: number; ht: number }
/** Le coût de revient d'une portion, hors taxes, en centimes, par identifiant de plat. C'est ici que se branchent les Fiches techniques. */
export type Couts = Record<string, number>;

export interface PlatAnalyse {
  platId: string; nom: string; categorie: string | null; enVente: boolean; prixTtc: number;
  quantite: number; chiffre: { ttc: number; ht: number };
  /** Ce que rapporte une portion, hors taxes : prix moyen réellement vendu, moins le coût. Vide sans fiche technique. */
  cout: number | null; margeUnitaire: number | null; margeTotale: number | null;
  populaire: boolean; rentable: boolean;
  groupe: Groupe; libelle: string;
  /** Vrai quand le coût manque : le plat est classé sur ses ventes seules. */
  surVentesSeules: boolean;
  raison: string; suggestion: string;
  /** La période d'avant, de même durée, et l'évolution des quantités en pourcentage (A42-F4). */
  avant: { quantite: number; ht: number } | null; evolution: number | null;
}
export interface Analyse {
  /** Les repères du classement : un plat est « vendu » au-dessus de cette quantité, « rentable » au-dessus de cette marge (ou de ce chiffre, sans fiche technique). */
  reperes: { quantite: number; marge: number | null; chiffre: number };
  avecCout: number; sansCout: number;
  /** Dit clairement sur quoi repose le classement. */
  avertissement: string | null;
  groupes: Record<Groupe, number>;
  plats: PlatAnalyse[];
}

const un = (q: number) => `${q} ${q > 1 ? "ventes" : "vente"}`;
/**
 * Le classement. Vendu : au moins 70 % de la quantité moyenne par plat (le repère habituel de l'analyse de carte).
 * Rentable : une marge par portion au moins égale à la marge moyenne des plats vendus ; sans coût, un chiffre hors taxes au moins égal au chiffre moyen par plat.
 */
export function analyserCarte(d: { plats: PlatCarte[]; ventes: Vente[]; avant?: Vente[]; couts?: Couts }): Analyse {
  const ventes = new Map(d.ventes.map((v) => [v.platId, v])), avant = d.avant ? new Map(d.avant.map((v) => [v.platId, v])) : null, couts = d.couts ?? {};
  const lignes = d.plats.map((p) => {
    const v = ventes.get(p.id), quantite = v?.quantite ?? 0, ht = v?.ht ?? 0;
    const cout = typeof couts[p.id] === "number" && Number.isFinite(couts[p.id]) ? Math.round(couts[p.id]!) : null;
    const prixMoyenHt = quantite ? Math.round(ht / quantite) : p.prixHt;
    return { p, quantite, ttc: v?.ttc ?? 0, ht, cout, margeUnitaire: cout === null ? null : prixMoyenHt - cout, margeTotale: cout === null ? null : ht - cout * quantite };
  });
  const n = lignes.length, totalQuantite = lignes.reduce((a, l) => a + l.quantite, 0);
  const seuilQuantite = n ? (totalQuantite / n) * 0.7 : 0, seuilChiffre = n ? lignes.reduce((a, l) => a + l.ht, 0) / n : 0;
  const chiffres = lignes.filter((l) => l.cout !== null), vendus = chiffres.filter((l) => l.quantite > 0);
  const seuilMarge = !chiffres.length ? null : vendus.length ? vendus.reduce((a, l) => a + l.margeTotale!, 0) / vendus.reduce((a, l) => a + l.quantite, 0) : chiffres.reduce((a, l) => a + l.margeUnitaire!, 0) / chiffres.length;
  const plats: PlatAnalyse[] = lignes.map((l) => {
    const seul = l.cout === null, populaire = l.quantite > 0 && l.quantite >= seuilQuantite;
    const rentable = seul ? l.ht > 0 && l.ht >= seuilChiffre : l.margeUnitaire! >= seuilMarge!;
    const groupe: Groupe = populaire ? (rentable ? "a-garder" : "a-revoir") : rentable ? "a-pousser" : "a-retirer";
    const combien = l.quantite ? `${populaire ? "Se vend bien" : "Se vend peu"} (${un(l.quantite)}, repère : ${Math.ceil(seuilQuantite)})` : "Aucune vente sur la période";
    const rapport = seul
      ? `${rentable ? "et pèse dans le chiffre" : "et pèse peu dans le chiffre"} (${ecrireMontant(l.ht)} hors taxes, moyenne par plat : ${ecrireMontant(Math.round(seuilChiffre))}). Sans fiche technique : classé sur ses ventes seules.`
      : `et rapporte ${ecrireMontant(l.margeUnitaire!)} par portion, ${rentable ? "au moins autant que" : "moins que"} la moyenne (${ecrireMontant(Math.round(seuilMarge!))}).`;
    // le prix qui amènerait la marge au niveau de la moyenne, pour une suggestion chiffrée
    const prixVise = !seul && l.p.prixHt > 0 ? Math.ceil(((l.cout! + seuilMarge!) * l.p.prixTtc) / l.p.prixHt / 10) * 10 : null;
    const suggestion = {
      "a-garder": "Gardez sa place sur la carte, son prix et sa recette.",
      "a-pousser": seul ? "Mettez-le en avant sur la carte ou faites-le proposer par la salle, et saisissez sa fiche technique pour connaître sa marge." : "Il rapporte bien mais se vend peu : remontez-le sur la carte, ou faites-le proposer par la salle.",
      "a-revoir": seul ? "Il se vend bien mais pèse peu : saisissez sa fiche technique pour savoir s'il rapporte, puis regardez son prix."
        : prixVise && prixVise > l.p.prixTtc ? `Il se vend bien mais rapporte peu : à ${ecrireMontant(prixVise)} au lieu de ${ecrireMontant(l.p.prixTtc)}, il rapporterait autant que la moyenne. Sinon, revoyez sa recette.` : "Il se vend bien mais rapporte peu : revoyez sa recette ou ses portions.",
      "a-retirer": l.quantite ? "Retirez-le ou remplacez-le, sauf s'il compte pour l'image de la maison." : "Personne ne l'a commandé : retirez-le, ou vérifiez qu'il est bien visible sur la carte.",
    }[groupe];
    const a = avant ? { quantite: avant.get(l.p.id)?.quantite ?? 0, ht: avant.get(l.p.id)?.ht ?? 0 } : null;
    return {
      platId: l.p.id, nom: l.p.nom, categorie: l.p.categorie, enVente: l.p.enVente, prixTtc: l.p.prixTtc, quantite: l.quantite, chiffre: { ttc: l.ttc, ht: l.ht },
      cout: l.cout, margeUnitaire: l.margeUnitaire, margeTotale: l.margeTotale, populaire, rentable, groupe, libelle: GROUPES[groupe], surVentesSeules: seul, raison: `${combien} ${rapport}`, suggestion,
      avant: a, evolution: a && a.quantite > 0 ? Math.round(((l.quantite - a.quantite) * 1000) / a.quantite) / 10 : null,
    };
  });
  const ordre: Groupe[] = ["a-garder", "a-pousser", "a-revoir", "a-retirer"], sansCout = plats.filter((p) => p.surVentesSeules).length;
  plats.sort((a, b) => ordre.indexOf(a.groupe) - ordre.indexOf(b.groupe) || b.quantite - a.quantite || a.nom.localeCompare(b.nom));
  return {
    reperes: { quantite: Math.ceil(seuilQuantite), marge: seuilMarge === null ? null : Math.round(seuilMarge), chiffre: Math.round(seuilChiffre) },
    avecCout: n - sansCout, sansCout,
    avertissement: !sansCout ? null : sansCout === n ? "Aucun plat n'a de fiche technique : le classement repose sur les ventes seules, pas sur la marge." : `${sansCout} ${sansCout > 1 ? "plats n'ont" : "plat n'a"} pas de fiche technique : ${sansCout > 1 ? "ils sont classés" : "il est classé"} sur ${sansCout > 1 ? "leurs" : "ses"} ventes seules.`,
    groupes: Object.fromEntries(ordre.map((g) => [g, plats.filter((p) => p.groupe === g).length])) as Record<Groupe, number>,
    plats,
  };
}

/** Les plats souvent commandés ensemble : sur combien d'additions on les trouve tous les deux (A42-F6). */
export function platsEnsemble(commandes: CommandeLue[], o: { minimum?: number; limite?: number } = {}) {
  const paires = new Map<string, number>(), noms = new Map<string, string>(), presents = new Map<string, number>();
  let additions = 0;
  for (const c of commandes) {
    const dues = c.lignes.filter(estDue);
    for (const l of dues) noms.set(l.platId, l.nom);
    const ids = [...new Set(dues.map((l) => l.platId))].sort();
    if (ids.length) additions++;
    for (const id of ids) presents.set(id, (presents.get(id) ?? 0) + 1);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) paires.set(`${ids[i]} ${ids[j]}`, (paires.get(`${ids[i]} ${ids[j]}`) ?? 0) + 1);
  }
  return [...paires.entries()].filter(([, n]) => n >= (o.minimum ?? 2)).map(([cle, n]) => {
    const [a, b] = (cle.split(" ") as [string, string]).sort((x, y) => noms.get(x)!.localeCompare(noms.get(y)!));
    // « quand on prend l'un, on prend l'autre » : la part des additions du plat le moins vendu des deux qui portent aussi l'autre
    return { a: { platId: a, nom: noms.get(a)! }, b: { platId: b, nom: noms.get(b)! }, additions: n, part: Math.round((n * 100) / additions), ensemble: Math.round((n * 100) / Math.min(presents.get(a)!, presents.get(b)!)) };
  }).sort((x, y) => y.additions - x.additions || y.ensemble - x.ensemble || x.a.nom.localeCompare(y.a.nom)).slice(0, o.limite ?? 20);
}

/** Les plats souvent annulés après l'envoi en cuisine, avec les raisons données (A42-F7). */
export function platsAnnules(commandes: CommandeLue[], o: { limite?: number } = {}) {
  const m = new Map<string, { platId: string; nom: string; annules: number; envoyes: number; raisons: Map<string, number> }>();
  for (const l of commandes.flatMap((c) => c.lignes)) {
    if (!l.envoyeeLe && l.etat !== "annulee") continue;
    const x = m.get(l.platId) ?? { platId: l.platId, nom: l.nom, annules: 0, envoyes: 0, raisons: new Map<string, number>() };
    x.envoyes += l.quantite;
    if (l.etat === "annulee") { x.annules += l.quantite; const r = l.raison?.trim().toLowerCase() || "sans raison"; x.raisons.set(r, (x.raisons.get(r) ?? 0) + 1); }
    m.set(l.platId, x);
  }
  return [...m.values()].filter((x) => x.annules > 0).map((x) => ({ platId: x.platId, nom: x.nom, annules: x.annules, envoyes: x.envoyes, taux: Math.round((x.annules * 1000) / x.envoyes) / 10,
    raisons: [...x.raisons.entries()].sort((a, b) => b[1] - a[1]).map(([raison, nombre]) => ({ raison, nombre })) }))
    .sort((a, b) => b.annules - a.annules || b.taux - a.taux).slice(0, o.limite ?? 20);
}

/**
 * L'effet d'un changement de prix (A42-F3), à ventes égales : on ne devine pas comment les clients réagiront.
 * On dit donc aussi combien de ventes il faudrait au nouveau prix pour faire au moins aussi bien qu'aujourd'hui.
 */
export function effetPrix(d: { quantite: number; prixTtc: number; nouveauPrixTtc: number; tauxTva: number; cout?: number | null }) {
  const ht = (ttc: number) => ttc - tvaComprise(ttc, d.tauxTva), cout = d.cout ?? null;
  const cote = (prix: number) => ({ prixTtc: prix, prixHt: ht(prix), chiffreHt: ht(prix) * d.quantite, marge: cout === null ? null : (ht(prix) - cout) * d.quantite });
  const avant = cote(d.prixTtc), apres = cote(d.nouveauPrixTtc);
  const gain = cout === null ? apres.prixHt : apres.prixHt - cout, cible = cout === null ? avant.chiffreHt : avant.marge!;
  return {
    avant, apres, surVentesSeules: cout === null,
    ecart: { chiffreHt: apres.chiffreHt - avant.chiffreHt, marge: cout === null ? null : apres.marge! - avant.marge! },
    /** Les ventes qu'il faut au nouveau prix pour retrouver le chiffre (ou la marge, si le coût est connu) d'aujourd'hui. Vide si aucun volume n'y suffit. */
    ventesPourEgaler: gain > 0 ? Math.ceil(cible / gain) : null,
  };
}
