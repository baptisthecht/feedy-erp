/** La façade HTTP des Fiches techniques, des Stocks et des Achats. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Base } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Carte } from "../carte/carte.js";
import { Achats } from "./achats.js";
import { Fiches } from "./fiches.js";
import { Stocks } from "./stocks.js";

/** Crée les trois services de la chaîne. Les Stocks se branchent sur les ventes dès leur création. */
export function creerStocks(base: Base, evenements: Evenements, carte: Carte) {
  const fichesTechniques = new Fiches(base, evenements, carte), stocks = new Stocks(base, evenements, carte);
  return { fichesTechniques, stocks, achats: new Achats(base, evenements, stocks, fichesTechniques) };
}
type Services = ReturnType<typeof creerStocks>;
export const STOCKS_SERVICES = Symbol("STOCKS");

const centimes = z.number().int().min(0), positif = z.number().int().min(1);
const prix = z.object({ centimes, pour: positif });
const ligne = z.object({ ingredientId: z.uuid(), conditionnement: z.string().optional(), facteur: positif.optional(), prix: centimes.optional(), reference: z.string().nullish() });
const fournisseur = z.object({ nom: z.string(), email: z.string().nullish(), telephone: z.string().nullish(), joursCommande: z.array(z.number().int()).optional(), joursLivraison: z.array(z.number().int()).optional(), minimum: centimes.optional(), note: z.string().optional() });

@Controller("etablissements/:e/fiches-techniques") @UseGuards(GardeCompte)
class FichesHttp {
  constructor(@Inject(STOCKS_SERVICES) private readonly s: Services) {}
  @Get() fiches(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.fichesTechniques.fichesDe(c, e); }
  @Get("ingredients") ingredients(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.fichesTechniques.ingredients(c, e); }
  @Put("ingredients/:i") @HttpCode(204) async regler(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string, @Body() b: unknown) {
    await this.s.fichesTechniques.reglerIngredient(c, e, i, lire(z.object({ unite: z.enum(["g", "ml", "piece"]).optional(), rendement: z.number().int().optional(), prix: prix.nullish(), achat: z.object({ nom: z.string(), facteur: positif }).nullish() }), b));
  }
  @Get("marges") marges(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.fichesTechniques.marges(c, e); }
  @Put("marges") @HttpCode(204) async marge(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    const x = lire(z.object({ categorieId: z.uuid().nullable(), marge: z.number().int().nullable() }), b);
    await this.s.fichesTechniques.reglerMarge(c, e, x.categorieId, x.marge);
  }
  @Get("plats/:p") fiche(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string) { return this.s.fichesTechniques.fiche(c, e, p); }
  @Put("plats/:p") @HttpCode(200) async composer(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) {
    await this.s.fichesTechniques.composer(c, e, p, lire(z.object({ ingredients: z.array(z.object({ id: z.uuid(), quantite: positif })).optional(), options: z.array(z.object({ optionId: z.uuid(), quantite: positif })).optional(),
      etapes: z.array(z.object({ texte: z.string(), photo: z.string().nullish() })).optional() }), b));
    return this.s.fichesTechniques.fiche(c, e, p);
  }
}

@Controller("etablissements/:e/stocks") @UseGuards(GardeCompte)
class StocksHttp {
  constructor(@Inject(STOCKS_SERVICES) private readonly s: Services) {}
  @Get() stock(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.stocks.stock(c, e); }
  @Get("valeur") valeur(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.stocks.valeur(c, e); }
  @Get("mouvements") mouvements(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) {
    return this.s.stocks.mouvements(c, e, lire(z.object({ ingredientId: z.uuid().optional(), sorte: z.enum(["reception", "vente", "perte", "casse", "repas-personnel", "inventaire"]).optional(), avant: z.coerce.number().int().optional(), limite: z.coerce.number().int().optional() }), q));
  }
  @Post("mouvements") @HttpCode(200) sortie(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.s.stocks.noterSortie(c, e, lire(z.object({ ingredientId: z.uuid(), sorte: z.enum(["perte", "casse", "repas-personnel"]), quantite: positif, raison: z.string().optional() }), b));
  }
  @Put("ingredients/:i") @HttpCode(204) async suivi(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string, @Body() b: unknown) {
    await this.s.stocks.reglerSuivi(c, e, i, lire(z.object({ suivi: z.boolean().optional(), seuil: centimes.nullish(), aRecommander: positif.nullish(), lieuId: z.uuid().nullish() }), b));
  }
  @Get("lieux") lieux(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.stocks.lieux(c, e); }
  @Post("lieux") async creerLieu(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.s.stocks.creerLieu(c, e, lire(z.object({ nom: z.string() }), b).nom) }; }
  @Patch("lieux/:l") @HttpCode(204) async renommerLieu(@Ctx() c: Contexte, @Param("e") e: string, @Param("l") l: string, @Body() b: unknown) { await this.s.stocks.renommerLieu(c, e, l, lire(z.object({ nom: z.string() }), b).nom); }
  @Delete("lieux/:l") @HttpCode(204) async supprimerLieu(@Ctx() c: Contexte, @Param("e") e: string, @Param("l") l: string) { await this.s.stocks.supprimerLieu(c, e, l); }

  @Get("inventaire") inventaire(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.stocks.inventaire(c, e).then((inventaire) => ({ inventaire })); }
  @Post("inventaire") async ouvrir(@Ctx() c: Contexte, @Param("e") e: string) { return { id: await this.s.stocks.ouvrirInventaire(c, e) }; }
  @Put("inventaires/:v/comptages") @HttpCode(204) async compter(@Ctx() c: Contexte, @Param("e") e: string, @Param("v") v: string, @Body() b: unknown) {
    await this.s.stocks.compter(c, e, v, lire(z.object({ ingredientId: z.uuid(), lieuId: z.uuid().nullish(), quantite: centimes.nullable() }), b));
  }
  @Post("inventaires/:v/cloture") @HttpCode(200) cloturer(@Ctx() c: Contexte, @Param("e") e: string, @Param("v") v: string) { return this.s.stocks.cloturerInventaire(c, e, v); }
  @Delete("inventaires/:v") @HttpCode(204) async annuler(@Ctx() c: Contexte, @Param("e") e: string, @Param("v") v: string) { await this.s.stocks.annulerInventaire(c, e, v); }
  @Get("inventaires") inventaires(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.stocks.inventaires(c, e); }
  @Get("inventaires/:v") ecarts(@Ctx() c: Contexte, @Param("e") e: string, @Param("v") v: string) { return this.s.stocks.ecarts(c, e, v); }
}

@Controller("etablissements/:e/achats") @UseGuards(GardeCompte)
class AchatsHttp {
  constructor(@Inject(STOCKS_SERVICES) private readonly s: Services) {}
  @Get("fournisseurs") fournisseurs(@Ctx() c: Contexte, @Param("e") e: string, @Query("corbeille") corbeille?: string) { return this.s.achats.fournisseurs(c, e, { corbeille: corbeille === "1" }); }
  @Post("fournisseurs") async creer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.s.achats.creerFournisseur(c, e, lire(fournisseur, b)) }; }
  @Patch("fournisseurs/:f") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { await this.s.achats.modifierFournisseur(c, e, f, lire(fournisseur.partial(), b)); }
  @Delete("fournisseurs/:f") @HttpCode(204) async supprimer(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { await this.s.achats.supprimerFournisseur(c, e, f); }
  @Post("fournisseurs/:f/restaurer") @HttpCode(204) async restaurer(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { await this.s.achats.supprimerFournisseur(c, e, f, false); }
  @Put("fournisseurs/:f/catalogue/:i") @HttpCode(204) async offre(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Param("i") i: string, @Body() b: unknown) {
    await this.s.achats.reglerOffre(c, e, f, { ingredientId: i, ...lire(z.object({ reference: z.string().nullish(), conditionnement: z.string(), facteur: positif, prix: centimes }), b) });
  }
  @Delete("fournisseurs/:f/catalogue/:i") @HttpCode(204) async retirer(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Param("i") i: string) { await this.s.achats.retirerOffre(c, e, f, i); }
  @Get("prix/:i") comparer(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string) { return this.s.achats.comparer(c, e, i); }
  @Get("proposition") proposition(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.achats.proposition(c, e); }

  @Get("commandes") commandes(@Ctx() c: Contexte, @Param("e") e: string, @Query("etat") etat?: string) { return this.s.achats.commandes(c, e, { etat: etat === undefined ? undefined : lire(z.enum(["brouillon", "passee", "recue", "annulee"]), etat) }); }
  @Post("commandes") async commander(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.s.achats.creerCommande(c, e, lire(z.object({ fournisseurId: z.uuid(), lignes: z.array(ligne.extend({ quantite: positif })), note: z.string().optional() }), b)) };
  }
  @Get("commandes/:k") commande(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { return this.s.achats.commande(c, e, k); }
  @Patch("commandes/:k") @HttpCode(204) async modifierCommande(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) {
    await this.s.achats.modifierCommande(c, e, k, lire(z.object({ lignes: z.array(ligne.extend({ quantite: positif })).optional(), note: z.string().optional() }), b));
  }
  @Post("commandes/:k/passer") @HttpCode(200) passer(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { return this.s.achats.passerCommande(c, e, k); }
  @Post("commandes/:k/annuler") @HttpCode(204) async annuler(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { await this.s.achats.annulerCommande(c, e, k); }
  @Post("commandes/:k/reception") @HttpCode(200) recevoir(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) {
    return this.s.achats.recevoir(c, e, k, lire(z.object({ lignes: z.array(z.object({ ligneId: z.uuid(), recue: centimes, prix: centimes.optional() })), ajouts: z.array(ligne.extend({ recue: positif })).optional() }), b));
  }
  @Put("commandes/:k/facture") @HttpCode(200) facturer(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) {
    return this.s.achats.facturer(c, e, k, lire(z.object({ numero: z.string(), date: z.string(), montant: centimes }), b));
  }
  @Post("livraisons") @HttpCode(200) livraison(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.s.achats.recevoirSansCommande(c, e, lire(z.object({ fournisseurId: z.uuid(), lignes: z.array(ligne.extend({ recue: positif })) }), b));
  }
}

@Module({})
export class StocksModule {
  static avec(services: Services) { return { module: StocksModule, controllers: [FichesHttp, StocksHttp, AchatsHttp], providers: [{ provide: STOCKS_SERVICES, useValue: services }] }; }
}
