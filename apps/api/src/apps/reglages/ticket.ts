/** La mise en page des tickets et des bons, pour une imprimante thermique de 42 caractères de large, en noir et blanc. Aucune base de données ici. */
import { ecrireMontant, ecrireTaux } from "@feedy/core";

const L = 42;
const net = (s: string) => s.replace(/[  ]/g, " ");
const centre = (s: string) => { const t = net(s).slice(0, L); return " ".repeat(Math.floor((L - t.length) / 2)) + t; };
const deuxColonnes = (g: string, d: string) => { const droite = net(d), gauche = net(g).slice(0, L - droite.length - 1); return gauche + " ".repeat(L - gauche.length - droite.length) + droite; };
const trait = "-".repeat(L);

export interface DonneesTicket {
  etablissement: { nom: string; adresse?: string | null; codePostal?: string | null; ville?: string | null; numeroEntreprise?: string | null; libelleNumero: string };
  table: string | null; numero: number; le: Date; fuseau: string;
  lignes: { nom: string; quantite: number; prixUnitaire: number; options: string[]; offert: boolean }[];
  addition: { sousTotal: number; remise: number; total: number; paye: number; pourboires: number; reste: number; tva: { taux: number; ttc: number; tva: number; ht: number }[] };
}
/** Le ticket remis au client : les mentions du pays, le détail, la TVA par taux. Ce n'est pas un ticket de caisse fiscal (phase 1). */
export function ticket(d: DonneesTicket): string {
  const e = d.etablissement, o: string[] = [centre(e.nom.toUpperCase())];
  if (e.adresse) o.push(centre(e.adresse));
  if (e.codePostal || e.ville) o.push(centre(`${e.codePostal ?? ""} ${e.ville ?? ""}`.trim()));
  if (e.numeroEntreprise) o.push(centre(`${e.libelleNumero} ${e.numeroEntreprise}`));
  const quand = new Intl.DateTimeFormat("fr-FR", { timeZone: d.fuseau, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d.le);
  o.push("", deuxColonnes(d.table ? `Table ${d.table}` : "À emporter", `N° ${d.numero}`), quand, trait);
  for (const l of d.lignes) {
    o.push(deuxColonnes(`${l.quantite} ${l.nom}`, l.offert ? "offert" : ecrireMontant(l.prixUnitaire * l.quantite)));
    for (const x of l.options) o.push(`   ${net(x)}`.slice(0, L));
  }
  o.push(trait);
  if (d.addition.remise) o.push(deuxColonnes("Sous-total", ecrireMontant(d.addition.sousTotal)), deuxColonnes("Remise", `-${ecrireMontant(d.addition.remise)}`));
  o.push(deuxColonnes("TOTAL", ecrireMontant(d.addition.total)), "");
  for (const t of d.addition.tva) o.push(deuxColonnes(`TVA ${ecrireTaux(t.taux)} sur ${ecrireMontant(t.ht)}`, ecrireMontant(t.tva)));
  if (d.addition.paye) o.push("", deuxColonnes("Déjà payé", ecrireMontant(d.addition.paye)));
  if (d.addition.pourboires) o.push(deuxColonnes("Pourboire pour l'équipe", ecrireMontant(d.addition.pourboires)));
  if (d.addition.reste) o.push(deuxColonnes("Reste à payer", ecrireMontant(d.addition.reste)));
  o.push("", centre("Merci de votre visite."), centre("Ce document n'est pas un ticket de caisse."));
  return o.join("\n");
}
/** Le bon de cuisine : gros, court, l'allergie en toutes lettres en haut. */
export function bon(d: { table: string | null; numero: number; envoi: number; le: Date; fuseau: string; allergies: string | null; lignes: { nom: string; quantite: number; options: string[]; note: string | null; couvert: number | null }[] }): string {
  const heure = new Intl.DateTimeFormat("fr-FR", { timeZone: d.fuseau, hour: "2-digit", minute: "2-digit" }).format(d.le);
  const o = [deuxColonnes(d.table ? `TABLE ${d.table}` : `COMMANDE ${d.numero}`, heure), deuxColonnes(`Envoi ${d.envoi}`, `N° ${d.numero}`), trait];
  if (d.allergies) o.push(`ALLERGIE : ${net(d.allergies).toUpperCase()}`.slice(0, L), trait);
  for (const l of d.lignes) {
    o.push(`${l.quantite} x ${net(l.nom)}`.slice(0, L));
    for (const x of l.options) o.push(`     ${net(x)}`.slice(0, L));
    if (l.note) o.push(`     >> ${net(l.note)}`.slice(0, L));
    if (l.couvert) o.push(`     couvert ${l.couvert}`);
  }
  return o.join("\n");
}
export const essai = (nom: string) => [centre("FEEDY"), centre("Essai d'impression"), trait, centre(nom), centre("Si vous lisez ceci,"), centre("l'imprimante fonctionne.")].join("\n");
