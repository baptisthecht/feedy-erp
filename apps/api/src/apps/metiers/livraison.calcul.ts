/**
 * Les règles de la Livraison (A07), sans base de données : qui est présent, les étapes d'une course, la preuve de remise,
 * l'heure d'arrivée estimée, ce qu'il faut encaisser à la porte. Itinéraire, carte et heure d'arrivée calculée d'après la circulation :
 * hors périmètre (il faudrait un service de cartes). L'heure d'arrivée est un délai réglable, ou une heure saisie.
 */
import { entier } from "./outils.js";

export type Etape = "attribuee" | "partie" | "livree" | "echec";
export type Geste = "partir" | "livrer" | "echouer";

export interface CreneauLu { ficheId: string | null; debut: Date; fin: Date; publie: boolean }
/** Règle A07-R1 : une commande n'est attribuée qu'à un livreur présent au planning, c'est-à-dire dans un créneau publié qui couvre l'instant. Un brouillon ne compte pas. */
export function livreurPresent(creneaux: CreneauLu[], ficheId: string, instant: Date): boolean {
  return creneaux.some((c) => c.publie && c.ficheId === ficheId && c.debut <= instant && instant < c.fin);
}

const SUITE: Record<Etape, Partial<Record<Geste, Etape>>> = {
  attribuee: { partir: "partie", echouer: "echec" },
  partie: { livrer: "livree", echouer: "echec" },
  livree: {}, echec: {},
};
/** L'étape après un geste, ou null si le geste n'est pas permis à ce stade. */
export const etapeApres = (etape: Etape, geste: Geste): Etape | null => SUITE[etape][geste] ?? null;
export const ETAPES: { cle: Etape | "en-cuisine"; libelle: string }[] = [
  { cle: "en-cuisine", libelle: "En préparation" }, { cle: "attribuee", libelle: "Confiée à un livreur" }, { cle: "partie", libelle: "En route" }, { cle: "livree", libelle: "Livrée" },
];
/** Ce que le client lit de l'étape de sa livraison. */
export const LIBELLE_ETAPE: Record<Etape | "en-cuisine", string> = { "en-cuisine": "Votre commande est en préparation.", attribuee: "Un livreur va prendre votre commande.", partie: "Votre commande est en route.", livree: "Votre commande est livrée.", echec: "La livraison n'a pas pu se faire. Le restaurant vous appelle." };

/** Règle A07-R2 : la preuve de remise est un code donné au client, ou, quand le client est absent, une note du livreur. La photo et la signature ne sont pas faites. */
export function verifierPreuve(o: { code: string; saisi?: string | null; note?: string | null }): { ok: true; sorte: "code" | "note"; note: string | null } | { ok: false; code: string; message: string } {
  const saisi = (o.saisi ?? "").replace(/\s/g, "");
  if (saisi) return saisi === o.code ? { ok: true, sorte: "code", note: o.note?.trim() || null } : { ok: false, code: "code-faux", message: "Ce code n'est pas le bon. Demandez-le de nouveau au client : il est sur sa page de suivi." };
  const note = (o.note ?? "").trim();
  if (note.length >= 3) return { ok: true, sorte: "note", note: note.slice(0, 300) };
  return { ok: false, code: "preuve-manquante", message: "Demandez au client son code de remise. Sans lui, écrivez en une phrase à qui et où la commande a été remise." };
}

/** L'heure d'arrivée estimée : le départ, plus le délai réglé par course déjà à faire avant celle-ci, elle comprise. */
export const arriveeEstimee = (o: { depart: Date; rang: number; delaiMinutes: number }): Date => new Date(o.depart.getTime() + (o.rang + 1) * o.delaiMinutes * 60000);

/** Ce qu'il faut encaisser à la livraison : le reste de l'addition, et les frais de livraison quand la commande n'a pas été payée en ligne (ils paient avec le paiement en ligne sinon). */
export function aEncaisser(o: { reste: number; fraisLivraison: number; payeeEnLigne: boolean }): { reste: number; frais: number; total: number } {
  const frais = o.payeeEnLigne ? 0 : o.fraisLivraison;
  return { reste: o.reste, frais, total: o.reste + frais };
}

export interface ReglagesLivraison { parTournee: number; delaiParCourse: number }
export const lireReglagesLivraison = (brut: Record<string, unknown>): ReglagesLivraison => ({ parTournee: entier(brut.parTournee, 4, 1, 20), delaiParCourse: entier(brut.delaiParCourse, 15, 1, 120) });
export function verifierReglagesLivraison(m: Partial<ReglagesLivraison>): string | null {
  if (m.parTournee !== undefined && entier(m.parTournee, -1, 1, 20) < 0) return "Le nombre de commandes par tournée est entre 1 et 20.";
  if (m.delaiParCourse !== undefined && entier(m.delaiParCourse, -1, 1, 120) < 0) return "Le délai par course est entre 1 et 120 minutes.";
  return null;
}

/** Le message du départ : le lien de suivi, le code de remise et l'heure estimée (critère A07-C1). */
export function messageDepart(o: { restaurant: string; prenom: string; numero: number; lien: string; code: string; arrivee: string | null; livreur: string }): { sujet: string; corps: string } {
  return {
    sujet: `Votre commande n° ${o.numero} est en route, ${o.restaurant}`,
    corps: [`Bonjour${o.prenom ? ` ${o.prenom}` : ""},`, ``, `${o.livreur} part avec votre commande n° ${o.numero}.${o.arrivee ? ` Arrivée estimée : ${o.arrivee}.` : ""}`, ``, `Suivez-la ici : ${o.lien}`,
      `Au moment de la remise, donnez ce code au livreur : ${o.code}`, ``, `À tout de suite,`, o.restaurant].join("\n"),
  };
}
