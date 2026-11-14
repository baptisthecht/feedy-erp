/**
 * Le texte du Brief du jour (A40). Aucune base de données ici.
 * Le brief est court : ce qui est normal n'y figure pas (règle A40-R1). Chaque ligne dit où agir (règle A40-R2).
 */
import { ecrireMontant } from "@feedy/core";
import { comparer, type Resume } from "./chiffres.calcul.js";
import { ecrireJour, nomDuJour } from "./periode.js";

export type Sorte = "matin" | "soir";
/** Une ligne du brief. « chemin » est l'écran de Feedy où l'on agit ; « poids » range les lignes, la plus importante d'abord. */
export interface LigneBrief { rubrique: string; texte: string; chemin: string; poids: number }
export interface Brief { sorte: Sorte; jour: string; sujet: string; lignes: LigneBrief[]; corps: string }

/** Au-delà, le brief ne se lit plus en moins d'une minute (critère A40-C1) : le reste est annoncé d'une ligne. */
export const LIGNES_AU_PLUS = 8;
const nbsp = " ", s = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
const liste = (noms: string[], max = 4) => (noms.length > max ? `${noms.slice(0, max).join(", ")} et ${noms.length - max} de plus` : noms.join(", "));
const signe = (p: number) => `${p > 0 ? "+" : "−"}${nbsp}${Math.abs(p).toString().replace(".", ",")}${nbsp}%`;

function finir(sorte: Sorte, jour: string, etablissement: string, lignes: LigneBrief[], lien: string, rien: string): Brief {
  const triees = [...lignes].sort((a, b) => b.poids - a.poids), gardees = triees.slice(0, LIGNES_AU_PLUS), reste = triees.length - gardees.length;
  if (reste > 0) gardees.push({ rubrique: "suite", texte: `Et ${s(reste, "autre point", "autres points")} dans Feedy.`, chemin: sorte === "soir" ? "/chiffres" : "/service", poids: 0 });
  if (!gardees.length) gardees.push({ rubrique: "rien", texte: rien, chemin: "/service", poids: 0 });
  const corps = [`Bonjour,`, ``, sorte === "matin" ? `Ce qui vous attend ce ${ecrireJour(jour)} chez ${etablissement}${nbsp}:` : `Le bilan du ${ecrireJour(jour)} chez ${etablissement}${nbsp}:`, ``,
    ...gardees.flatMap((l) => [`- ${l.texte}`, `  ${lien}${l.chemin}`]), ``, `Bon service.`].join("\n");
  return { sorte, jour, sujet: sorte === "matin" ? `Brief du ${ecrireJour(jour)}` : `Bilan du ${ecrireJour(jour)}`, lignes: gardees, corps };
}

/**
 * Le matin : ce qui attend le restaurant. « extras » reçoit les lignes des apps qui se brancheront (réservations, météo, absences, produits à commander, anniversaires).
 */
export function composerMatin(d: {
  etablissement: string; jour: string; lien: string;
  /** Le même jour de la semaine précédente : un repère pour la journée qui commence. */
  reference: Resume | null;
  fermeture: { raison: string | null } | null;
  ruptures: string[];
  /** Les tables ouvertes un jour précédent et jamais libérées. */
  tablesOubliees: string[];
  /** Ce qui reste à encaisser sur les additions d'hier. */
  resteHier: number;
  extras?: LigneBrief[];
}): Brief {
  const l: LigneBrief[] = [...(d.extras ?? [])];
  if (d.fermeture) l.push({ rubrique: "fermeture", poids: 100, chemin: "/reglages", texte: `Le restaurant est noté fermé aujourd'hui${d.fermeture.raison ? ` (${d.fermeture.raison})` : ""}. Si c'est une erreur, corrigez les fermetures.` });
  if (d.tablesOubliees.length) l.push({ rubrique: "tables", poids: 90, chemin: "/plan", texte: `${s(d.tablesOubliees.length, "table est restée ouverte", "tables sont restées ouvertes")} depuis un service précédent${nbsp}: ${liste(d.tablesOubliees)}. Encaissez ou libérez avant d'ouvrir.` });
  if (d.resteHier > 0) l.push({ rubrique: "reste", poids: 80, chemin: "/plan", texte: `${ecrireMontant(d.resteHier)} restent à encaisser sur les additions d'hier.` });
  if (d.ruptures.length) l.push({ rubrique: "ruptures", poids: 70, chemin: "/ingredients", texte: `${s(d.ruptures.length, "ingrédient est en rupture", "ingrédients sont en rupture")}${nbsp}: ${liste(d.ruptures.map((r) => r.toLowerCase()))}. Commandez, ou remettez en stock à la livraison.` });
  if (d.reference && d.reference.additions > 0 && !d.fermeture) l.push({ rubrique: "repere", poids: 10, chemin: "/chiffres", texte: `Pour repère, ${nomDuJour(d.jour)} dernier${nbsp}: ${s(d.reference.couverts, "couvert", "couverts")}, ${ecrireMontant(d.reference.total.ttc)} toutes taxes comprises.` });
  return finir("matin", d.jour, d.etablissement, l, d.lien, "Rien de particulier ce matin.");
}

/** Le soir : le bilan du service. Le chiffre et les couverts y sont toujours ; le reste seulement s'il sort de l'ordinaire. */
export function composerSoir(d: {
  etablissement: string; jour: string; lien: string;
  resume: Resume;
  /** Le même jour de la semaine précédente (A40-F7). */
  reference: Resume | null;
  objectifJour: number | null;
  /** Le temps visé en cuisine, en minutes. */
  tempsVise: number;
  additionsRouvertes: number;
  tablesOuvertes: string[];
  extras?: LigneBrief[];
}): Brief {
  const r = d.resume, l: LigneBrief[] = [...(d.extras ?? [])];
  if (!r.additions) return finir("soir", d.jour, d.etablissement, [...l, { rubrique: "chiffre", poids: 100, chemin: "/chiffres", texte: "Aucune vente aujourd'hui." }], d.lien, "");
  l.push({ rubrique: "chiffre", poids: 100, chemin: "/chiffres", texte: `Chiffre du jour${nbsp}: ${ecrireMontant(r.total.ttc)} toutes taxes comprises (${ecrireMontant(r.total.ht)} hors taxes), ${s(r.couverts, "couvert", "couverts")}, ticket moyen de ${ecrireMontant(r.ticketMoyen.parAddition!.ttc)}.` });
  if (d.reference && d.reference.additions > 0) {
    const e = comparer(r, d.reference);
    l.push({ rubrique: "comparaison", poids: 95, chemin: "/chiffres", texte: `${nomDuJour(d.jour)[0]!.toUpperCase()}${nomDuJour(d.jour).slice(1)} dernier${nbsp}: ${ecrireMontant(d.reference.total.ttc)} et ${s(d.reference.couverts, "couvert", "couverts")}, soit ${signe(e.chiffre.pourcent ?? 0)} de chiffre aujourd'hui.` });
  }
  if (d.objectifJour && r.total.ttc < d.objectifJour) l.push({ rubrique: "objectif", poids: 60, chemin: "/chiffres", texte: `L'objectif du jour (${ecrireMontant(d.objectifJour)}) n'est pas atteint${nbsp}: il manque ${ecrireMontant(d.objectifJour - r.total.ttc)}.` });
  const incidents = [r.annulations.nombre && `${s(r.annulations.nombre, "plat annulé", "plats annulés")} (${ecrireMontant(r.annulations.montant)})`, r.offerts.nombre && `${s(r.offerts.nombre, "plat offert", "plats offerts")} (${ecrireMontant(r.offerts.montant)})`,
    r.remises.nombre && `${s(r.remises.nombre, "remise", "remises")} (${ecrireMontant(r.remises.montant)})`, d.additionsRouvertes && s(d.additionsRouvertes, "addition rouverte", "additions rouvertes")].filter((x): x is string => !!x);
  if (incidents.length) l.push({ rubrique: "incidents", poids: 80, chemin: "/controle", texte: `Incidents${nbsp}: ${incidents.join(", ")}.` });
  if (r.attenteCuisine.minutes !== null && r.attenteCuisine.minutes > d.tempsVise) l.push({ rubrique: "attente", poids: 70, chemin: "/chiffres", texte: `Attente moyenne en cuisine${nbsp}: ${r.attenteCuisine.minutes}${nbsp}minutes, pour ${d.tempsVise} visées.` });
  if (d.tablesOuvertes.length || r.resteAPayer > 0) l.push({ rubrique: "tables", poids: 75, chemin: "/plan",
    texte: [d.tablesOuvertes.length && `${s(d.tablesOuvertes.length, "table est encore ouverte", "tables sont encore ouvertes")} (${liste(d.tablesOuvertes)})`, r.resteAPayer > 0 && `${ecrireMontant(r.resteAPayer)} restent à encaisser`].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()) + "." });
  return finir("soir", d.jour, d.etablissement, l, d.lien, "");
}

/** Les réglages du brief (réglage « brief ») : l'heure du matin, l'heure du soir, à qui l'envoyer. « false » coupe un des deux. */
export interface ReglageBrief { matin: string | null; soir: string | null; destinataires: string[] | null }
export function lireReglage(reglage: unknown): ReglageBrief {
  const x = (reglage ?? {}) as Record<string, unknown>, HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const heure = (v: unknown, defaut: string) => (v === false || v === null ? null : typeof v === "string" && HEURE.test(v) ? v : defaut);
  const adresses = Array.isArray(x.destinataires) ? x.destinataires.filter((a): a is string => typeof a === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.trim())).map((a) => a.trim().toLowerCase()) : [];
  return { matin: heure(x.matin, "08:00"), soir: heure(x.soir, "23:00"), destinataires: adresses.length ? [...new Set(adresses)] : null };
}
/** Les briefs dont l'heure est passée aujourd'hui et qui n'ont pas encore été écrits. */
export function briefsDus(r: ReglageBrief, hhmm: string, dejaEcrits: Sorte[]): Sorte[] {
  return (["matin", "soir"] as const).filter((sorte) => r[sorte] !== null && hhmm >= r[sorte]! && !dejaEcrits.includes(sorte));
}
