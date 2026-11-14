/**
 * Les calculs de la chaîne « vente, recette, stock, coût, marge, achats ». Aucun accès à la base : réutilisables hors connexion et faciles à tester.
 * Montants en centimes entiers ; quantités en entiers dans l'unité de base de l'ingrédient (gramme, millilitre ou pièce).
 */
import { ecrireMontant, tvaComprise } from "@feedy/core";

export type Unite = "g" | "ml" | "piece";
/** Un prix d'achat hors taxes : « centimes » pour « pour » unités de base. 12 € le kilo = { centimes: 1200, pour: 1000 }. */
export interface Prix { centimes: number; pour: number }

/** Ce qu'il faut sortir du stock pour avoir « net » dans l'assiette, quand la préparation ne garde que « rendement » pour cent (règle A20-F5). */
export const brut = (net: number, rendement: number): number => Math.ceil((net * 100) / rendement);
/** Le coût d'une quantité à un prix donné, arrondi au centime. */
export const coutDe = (quantite: number, prix: Prix): number => Math.round((quantite * prix.centimes) / prix.pour);
/** Vrai quand le prix « a » est plus élevé que « b », à quantité égale. Sans division : pas d'erreur d'arrondi. */
export const plusCher = (a: Prix, b: Prix): boolean => a.centimes * b.pour > b.centimes * a.pour;

/** « 1,5 kg », « 250 g », « 75 cl », « 12 pièces » : une quantité de base, écrite pour être lue. */
export function ecrireQuantite(q: number, unite: Unite): string {
  const nombre = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
  if (unite === "piece") return `${q} ${Math.abs(q) > 1 ? "pièces" : "pièce"}`;
  if (unite === "g") return Math.abs(q) >= 1000 ? `${nombre(q / 1000)} kg` : `${q} g`;
  return Math.abs(q) >= 1000 ? `${nombre(q / 1000)} l` : Math.abs(q) >= 10 && q % 10 === 0 ? `${q / 10} cl` : `${q} ml`;
}

// ---------- La fiche technique : coût, marge, prix conseillé

export interface LigneFiche { ingredientId: string; nom: string; unite: Unite | null; quantite: number | null; rendement: number; prix: Prix | null }
export interface OptionFiche { groupe: string; nom: string; supplement: number; ingredientId: string | null; ingredient: string | null; unite: Unite | null; quantite: number | null; rendement: number; prix: Prix | null }
export interface DonneesFiche {
  /** Le prix de vente sur place, toutes taxes comprises. */
  prixTtc: number;
  /** En millièmes : 120 = 12 %. */
  tauxTva: number;
  /** La marge visée, en pour cent du prix hors taxes. */
  margeVisee: number | null;
  lignes: LigneFiche[];
  options: OptionFiche[];
}
const ht = (ttc: number, taux: number) => ttc - tvaComprise(ttc, taux);
/** Le prix toutes taxes comprises le plus bas qui laisse la marge visée sur le hors-taxes (fonction A20-F7). */
export function prixConseille(cout: number, margePourCent: number, tauxTva: number): { ht: number; ttc: number } {
  const horsTaxes = Math.ceil((cout * 100) / (100 - margePourCent));
  return { ht: horsTaxes, ttc: Math.ceil((horsTaxes * (1000 + tauxTva)) / 1000) };
}
/**
 * Le coût de revient et la marge d'un plat (règle A20-R2) : la somme de ses ingrédients au dernier prix d'achat, pertes de préparation comprises.
 * Méthode à confirmer avec un comptable. Chaque ligne est arrondie au centime et le coût est la somme des lignes : ce que l'écran montre s'additionne.
 * La marge se compte sur le prix hors taxes. « complet » est faux tant qu'un ingrédient n'a pas sa quantité ou son prix : le coût est alors un minimum.
 */
export function calculerFiche(d: DonneesFiche) {
  const manquants: string[] = [];
  const lignes = d.lignes.map((l) => {
    const sortie = l.quantite === null ? null : brut(l.quantite, l.rendement);
    const cout = sortie === null || !l.prix ? null : coutDe(sortie, l.prix);
    if (cout === null) manquants.push(l.quantite === null ? `${l.nom} : quantité à indiquer` : `${l.nom} : prix d'achat à indiquer`);
    return { ingredientId: l.ingredientId, nom: l.nom, unite: l.unite, quantite: l.quantite, rendement: l.rendement, brut: sortie, cout };
  });
  const cout = lignes.reduce((a, l) => a + (l.cout ?? 0), 0);
  const prixHt = ht(d.prixTtc, d.tauxTva);
  const marge = prixHt - cout;
  const options = d.options.map((o) => {
    const sortie = o.quantite === null ? null : brut(o.quantite, o.rendement);
    const c = !o.ingredientId ? 0 : sortie === null || !o.prix ? null : coutDe(sortie, o.prix);
    const supplementHt = ht(o.supplement, d.tauxTva);
    // une option sans ingrédient ne coûte rien ; avec un ingrédient, il faut sa quantité et son prix
    return { groupe: o.groupe, nom: o.nom, supplement: o.supplement, ingredientId: o.ingredientId, ingredient: o.ingredient, unite: o.unite, quantite: o.quantite, brut: sortie, cout: c, marge: c === null ? null : supplementHt - c };
  });
  return {
    lignes, options, cout, complet: manquants.length === 0, manquants,
    prix: { ttc: d.prixTtc, ht: prixHt, tauxTva: d.tauxTva },
    marge,
    /** La marge en millièmes du prix hors taxes : 712 = 71,2 %. Vide pour un plat offert (prix nul). */
    tauxMarge: prixHt > 0 ? Math.round((marge * 1000) / prixHt) : null,
    /** La part du coût dans le prix hors taxes, en millièmes. */
    partCout: prixHt > 0 ? Math.round((cout * 1000) / prixHt) : null,
    margeVisee: d.margeVisee,
    prixConseille: d.margeVisee === null ? null : prixConseille(cout, d.margeVisee, d.tauxTva),
  };
}
export type FicheCalculee = ReturnType<typeof calculerFiche>;

// ---------- Ce qu'une vente retire du stock

export interface LigneVendue { platId: string; quantite: number; options: { groupe: string; nom: string }[] }
export interface Recette {
  /** La quantité de chaque ingrédient du plat. */
  plats: { platId: string; ingredientId: string; quantite: number }[];
  /** La quantité de l'ingrédient de chaque option. */
  options: { platId: string; groupe: string; option: string; ingredientId: string; quantite: number }[];
}
/**
 * Ce que des lignes vendues sortent du stock, par ingrédient, options comprises (règle A25-R1).
 * « rendements » ne contient que les ingrédients suivis : les autres ne sont pas comptés.
 */
export function sortiesDeVente(lignes: LigneVendue[], recette: Recette, rendements: ReadonlyMap<string, number>): Map<string, number> {
  const sorties = new Map<string, number>();
  const sortir = (ingredientId: string, net: number, fois: number) => {
    const r = rendements.get(ingredientId);
    if (r !== undefined) sorties.set(ingredientId, (sorties.get(ingredientId) ?? 0) + brut(net, r) * fois);
  };
  for (const l of lignes) {
    for (const r of recette.plats) if (r.platId === l.platId) sortir(r.ingredientId, r.quantite, l.quantite);
    for (const o of l.options) {
      const r = recette.options.find((x) => x.platId === l.platId && x.groupe === o.groupe && x.option === o.nom);
      if (r) sortir(r.ingredientId, r.quantite, l.quantite);
    }
  }
  return sorties;
}

// ---------- Le stock et sa valeur

export interface Stock { quantite: number; valeur: number }
/**
 * Applique un mouvement au stock d'un ingrédient et tient sa valeur au coût moyen pondéré (règle A25-R5, méthode à confirmer avec un comptable).
 * Une entrée avec son coût (une réception) ajoute ce coût à la valeur. Toute autre entrée et toute sortie sont valorisées au coût moyen,
 * ou au dernier prix d'achat quand le stock n'a pas de valeur. Le stock peut passer sous zéro (il peut être faux) : sa valeur est alors nulle.
 */
export function appliquer(s: Stock, delta: number, o: { cout?: number; prix: Prix | null }): Stock & { valeurMouvement: number } {
  const moyen: Prix | null = s.quantite > 0 && s.valeur > 0 ? { centimes: s.valeur, pour: s.quantite } : o.prix;
  const quantite = s.quantite + delta;
  if (delta >= 0) {
    const cout = o.cout ?? (moyen ? coutDe(delta, moyen) : 0);
    // après un stock nul ou négatif, seule compte la valeur de ce qui reste, au prix de cette entrée
    const valeur = s.quantite > 0 ? s.valeur + cout : quantite > 0 && delta > 0 ? Math.round((quantite * cout) / delta) : 0;
    return { quantite, valeur, valeurMouvement: cout };
  }
  const sortie = moyen ? coutDe(-delta, moyen) : 0;
  return { quantite, valeur: quantite > 0 ? Math.max(0, s.valeur - sortie) : 0, valeurMouvement: -sortie };
}
/** Vrai quand le mouvement fait passer l'ingrédient à zéro : c'est là qu'il passe « en rupture » (règle A25-R2). */
export const tombeAZero = (avant: number, apres: number): boolean => avant > 0 && apres <= 0;
/** Vrai quand le mouvement fait passer l'ingrédient sous son seuil d'alerte (fonction A25-F5). */
export const passeSousLeSeuil = (avant: number, apres: number, seuil: number | null): boolean => seuil !== null && avant > seuil && apres <= seuil && apres > 0;

// ---------- L'inventaire

export interface ArticleCompte { ingredientId: string; nom: string; unite: Unite; quantite: number; valeur: number; prix: Prix | null }
/**
 * L'écart de chaque produit compté, en quantité et en valeur (critère A25-C2). Un produit compté dans plusieurs lieux est additionné.
 * Un produit qui n'a été compté nulle part n'est pas touché : il est rendu dans « nonComptes ».
 */
export function ecartsInventaire(articles: ArticleCompte[], comptages: { ingredientId: string; quantite: number }[]) {
  const comptes = new Map<string, number>();
  for (const c of comptages) comptes.set(c.ingredientId, (comptes.get(c.ingredientId) ?? 0) + c.quantite);
  const ecarts = articles.filter((a) => comptes.has(a.ingredientId)).map((a) => {
    const compte = comptes.get(a.ingredientId)!, ecart = compte - a.quantite;
    const apres = appliquer(a, ecart, { prix: a.prix });
    return { ingredientId: a.ingredientId, ingredient: a.nom, unite: a.unite, attendu: a.quantite, compte, ecart, valeur: apres.valeurMouvement, stock: { quantite: apres.quantite, valeur: apres.valeur } };
  });
  return {
    ecarts, nonComptes: articles.filter((a) => !comptes.has(a.ingredientId)).map((a) => ({ ingredientId: a.ingredientId, ingredient: a.nom })),
    /** La somme des écarts en valeur : négative quand il manque de la marchandise. */
    valeur: ecarts.reduce((s, e) => s + e.valeur, 0),
  };
}

// ---------- Les achats

export interface OffreCatalogue { fournisseurId: string; ingredientId: string; reference: string | null; conditionnement: string; facteur: number; prix: number }
const prixDe = (o: { prix: number; facteur: number }): Prix => ({ centimes: o.prix, pour: o.facteur });
/** Le prix d'une offre ramené à une mesure commune : au kilo, au litre ou à la pièce, en centimes. */
export const prixRamene = (o: { prix: number; facteur: number }, unite: Unite): number => coutDe(unite === "piece" ? 1 : 1000, prixDe(o));
/** Les offres d'un même produit, de la moins chère à la plus chère à quantité égale (fonction A26-F7). */
export function comparerOffres<T extends { prix: number; facteur: number }>(offres: T[], unite: Unite): (T & { prixRamene: number; moinsCher: boolean })[] {
  const tri = [...offres].sort((a, b) => (plusCher(prixDe(a), prixDe(b)) ? 1 : plusCher(prixDe(b), prixDe(a)) ? -1 : 0));
  return tri.map((o, i) => ({ ...o, prixRamene: prixRamene(o, unite), moinsCher: i === 0 || !plusCher(prixDe(o), prixDe(tri[0]!)) }));
}

export interface ArticleAProposer {
  ingredientId: string; nom: string; unite: Unite; quantite: number; seuil: number | null; aRecommander: number | null;
  /** Ce que les ventes ont sorti du stock sur la période observée (les sept derniers jours). */
  consommation: number;
}
/**
 * Les commandes à passer, par fournisseur (fonction A26-F2, règle A26-R3 pour le stock, les seuils et les ventes).
 * Un ingrédient suivi est proposé quand son stock est à son seuil ou dessous. On commande de quoi revenir au seuil et tenir la consommation
 * de la période, et au moins la « quantité à recommander » réglée ; le tout arrondi au conditionnement entier, chez le fournisseur le moins cher.
 * Les réservations et les prévisions n'entrent pas encore dans le calcul : ces apps n'existent pas.
 */
export function proposerCommandes(articles: ArticleAProposer[], offres: OffreCatalogue[], fournisseurs: { id: string; nom: string; minimum: number }[]) {
  const parFournisseur = new Map<string, { ingredientId: string; nom: string; unite: Unite; stock: number; seuil: number; besoin: number; reference: string | null; conditionnement: string; facteur: number; quantite: number; prix: number; total: number }[]>();
  const sansFournisseur: { ingredientId: string; nom: string; unite: Unite; stock: number; seuil: number; besoin: number }[] = [];
  const connus = new Set(fournisseurs.map((f) => f.id));
  for (const a of articles) {
    if (a.seuil === null || a.quantite > a.seuil) continue;
    const besoin = Math.max(a.aRecommander ?? 0, a.seuil + a.consommation - a.quantite, 1);
    const [offre] = comparerOffres(offres.filter((o) => o.ingredientId === a.ingredientId && connus.has(o.fournisseurId)), a.unite);
    if (!offre) { sansFournisseur.push({ ingredientId: a.ingredientId, nom: a.nom, unite: a.unite, stock: a.quantite, seuil: a.seuil, besoin }); continue; }
    const quantite = Math.ceil(besoin / offre.facteur);
    parFournisseur.set(offre.fournisseurId, [...(parFournisseur.get(offre.fournisseurId) ?? []),
      { ingredientId: a.ingredientId, nom: a.nom, unite: a.unite, stock: a.quantite, seuil: a.seuil, besoin, reference: offre.reference, conditionnement: offre.conditionnement, facteur: offre.facteur, quantite, prix: offre.prix, total: quantite * offre.prix }]);
  }
  return {
    fournisseurs: fournisseurs.filter((f) => parFournisseur.has(f.id)).map((f) => {
      const lignes = parFournisseur.get(f.id)!.sort((x, y) => x.nom.localeCompare(y.nom, "fr")), total = lignes.reduce((s, l) => s + l.total, 0);
      return { fournisseurId: f.id, nom: f.nom, lignes, total, minimum: f.minimum, sousLeMinimum: total < f.minimum };
    }),
    sansFournisseur,
  };
}

export interface LigneCommandee { ingredient: string; reference: string | null; conditionnement: string; quantite: number; prix: number }
/** Le texte d'une commande, prêt à être envoyé par e-mail ou lu au téléphone (fonction A26-F6). Feedy ne l'envoie pas lui-même. */
export function texteCommande(c: { etablissement: string; fournisseur: string; numero: number; lignes: LigneCommandee[]; note?: string }): { objet: string; texte: string } {
  const lignes = c.lignes.filter((l) => l.quantite > 0).map((l) => `- ${l.quantite} × ${l.conditionnement} de ${l.ingredient.charAt(0).toLowerCase() + l.ingredient.slice(1)}${l.reference ? ` (réf. ${l.reference})` : ""}`);
  const total = c.lignes.reduce((s, l) => s + l.quantite * l.prix, 0);
  return {
    objet: `Commande n° ${c.numero} – ${c.etablissement}`,
    texte: ["Bonjour,", "", `Voici notre commande n° ${c.numero} pour ${c.etablissement} :`, "", ...lignes, "", `Total estimé : ${ecrireMontant(total)} hors taxes.`,
      ...(c.note?.trim() ? ["", c.note.trim()] : []), "", "Merci de nous confirmer la date de livraison.", "", "Bonne journée,", c.etablissement].join("\n"),
  };
}

export interface LigneRecue { ingredient: string; conditionnement: string; quantite: number; prix: number; recue: number | null; prixRecu: number | null; prixPrecedent: number | null }
export interface Ecart { sorte: "quantite" | "non-commande" | "prix" | "facture"; ingredient: string | null; attendu: number; constate: number; message: string }
/**
 * Les écarts entre la commande, la livraison et la facture (règle A26-R2). Tant que rien n'est reçu, il n'y a rien à comparer.
 * « sansCommande » : la livraison n'a pas été commandée dans Feedy, on ne compare donc pas les quantités.
 */
export function ecartsReception(lignes: LigneRecue[], o: { sansCommande?: boolean; factureMontant?: number | null } = {}): Ecart[] {
  const ecarts: Ecart[] = [];
  const recues = lignes.filter((l) => l.recue !== null);
  for (const l of recues) {
    const recue = l.recue!, prixRecu = l.prixRecu ?? l.prix;
    if (!o.sansCommande && l.quantite === 0 && recue > 0) ecarts.push({ sorte: "non-commande", ingredient: l.ingredient, attendu: 0, constate: recue, message: `${l.ingredient} : ${recue} × ${l.conditionnement} livré sans avoir été commandé.` });
    else if (!o.sansCommande && recue !== l.quantite) ecarts.push({ sorte: "quantite", ingredient: l.ingredient, attendu: l.quantite, constate: recue,
      message: `${l.ingredient} : ${l.quantite} × ${l.conditionnement} commandé, ${recue} reçu.` });
    if (!o.sansCommande && l.quantite > 0 && recue > 0 && prixRecu !== l.prix) ecarts.push({ sorte: "prix", ingredient: l.ingredient, attendu: l.prix, constate: prixRecu,
      message: `${l.ingredient} : ${ecrireMontant(l.prix)} attendu par ${l.conditionnement}, ${ecrireMontant(prixRecu)} à la livraison.` });
  }
  if (recues.length && o.factureMontant !== null && o.factureMontant !== undefined) {
    const livre = recues.reduce((s, l) => s + l.recue! * (l.prixRecu ?? l.prix), 0);
    if (livre !== o.factureMontant) ecarts.push({ sorte: "facture", ingredient: null, attendu: livre, constate: o.factureMontant,
      message: `La facture est de ${ecrireMontant(o.factureMontant)} hors taxes, la livraison reçue vaut ${ecrireMontant(livre)}.` });
  }
  return ecarts;
}
/** Les prix qui ont augmenté à cette livraison, par rapport au dernier prix d'achat connu (fonction A26-F9). */
export function haussesDePrix(lignes: LigneRecue[]): { ingredient: string; avant: number; apres: number; message: string }[] {
  return lignes.filter((l) => l.recue !== null && l.recue > 0 && l.prixPrecedent !== null && (l.prixRecu ?? l.prix) > l.prixPrecedent).map((l) => {
    const apres = l.prixRecu ?? l.prix, avant = l.prixPrecedent!;
    return { ingredient: l.ingredient, avant, apres, message: `${l.ingredient} augmente : ${ecrireMontant(avant)} puis ${ecrireMontant(apres)} par ${l.conditionnement}.` };
  });
}
