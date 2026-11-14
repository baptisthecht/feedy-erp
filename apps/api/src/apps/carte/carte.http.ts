/** La façade HTTP de l'app Carte. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Carte } from "./carte.js";

export const CARTE_SERVICE = Symbol("CARTE");
const centimes = z.number().int().min(0);
const plat = z.object({
  nom: z.string(), prixSurPlace: centimes, prixEmporter: centimes.nullish(), prixLivraison: centimes.nullish(), description: z.string().optional(), categorieId: z.uuid().nullish(),
  familleTva: z.enum(["plat", "boisson", "alcool"]).optional(), poste: z.string().nullish(), photo: z.string().nullish(), enVente: z.boolean().optional(),
  ingredients: z.array(z.object({ id: z.uuid(), indispensable: z.boolean().optional() })).optional(),
  disponibilite: z.object({ jours: z.array(z.number().int()).optional(), de: z.string().optional(), a: z.string().optional() }).nullish(),
  groupes: z.array(z.object({ nom: z.string(), choixMin: z.number().int().optional(), choixMax: z.number().int().optional(),
    options: z.array(z.object({ nom: z.string(), supplement: centimes.optional(), ingredientId: z.uuid().nullish() })) })).optional(),
});

@Controller("etablissements/:e/carte") @UseGuards(GardeCompte)
class CarteHttp {
  constructor(@Inject(CARTE_SERVICE) private readonly carte: Carte) {}

  @Get() voir(@Ctx() c: Contexte, @Param("e") e: string) { return this.carte.carte(c, e); }

  @Get("categories") categories(@Ctx() c: Contexte, @Param("e") e: string) { return this.carte.categories(c, e); }
  @Post("categories") async creerCategorie(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.carte.creerCategorie(c, e, lire(z.object({ nom: z.string() }), b).nom) }; }

  @Get("ingredients") ingredients(@Ctx() c: Contexte, @Param("e") e: string) { return this.carte.ingredients(c, e); }
  @Post("ingredients") async creerIngredient(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.carte.creerIngredient(c, e, lire(z.object({ nom: z.string(), allergenes: z.array(z.string()).optional() }), b)) };
  }
  @Put("ingredients/:i/allergenes") @HttpCode(204) async allergenes(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string, @Body() b: unknown) {
    await this.carte.reglerAllergenes(c, e, i, lire(z.object({ allergenes: z.array(z.string()) }), b).allergenes);
  }
  @Post("ingredients/:i/rupture") @HttpCode(200) rupture(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string) { return this.carte.declarerRupture(c, e, i); }
  @Delete("ingredients/:i/rupture") @HttpCode(200) retour(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string) { return this.carte.declarerRetour(c, e, i); }

  @Patch("categories/:k") @HttpCode(204) async renommerCategorie(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { await this.carte.renommerCategorie(c, e, k, lire(z.object({ nom: z.string() }), b).nom); }
  @Delete("categories/:k") @HttpCode(204) async supprimerCategorie(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { await this.carte.supprimerCategorie(c, e, k); }
  @Patch("ingredients/:i") @HttpCode(204) async renommerIngredient(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string, @Body() b: unknown) { await this.carte.renommerIngredient(c, e, i, lire(z.object({ nom: z.string() }), b).nom); }
  @Delete("ingredients/:i") @HttpCode(204) async supprimerIngredient(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string) { await this.carte.supprimerIngredient(c, e, i); }
  @Get("plats/:p") platVu(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string) { return this.carte.platVu(c, e, p); }
  @Post("plats") async creerPlat(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.carte.creerPlat(c, e, lire(plat, b)) }; }
  @Patch("plats/:p") @HttpCode(204) async modifierPlat(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) { await this.carte.modifierPlat(c, e, p, lire(plat.partial(), b)); }
  @Delete("plats/:p") @HttpCode(204) async supprimerPlat(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string) { await this.carte.supprimerPlat(c, e, p); }
  @Post("plats/:p/dupliquer") async dupliquer(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string) { return { id: await this.carte.dupliquer(c, e, p) }; }
  @Put("ordre") @HttpCode(204) async ordonner(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { const x = lire(z.object({ quoi: z.enum(["plats", "categories"]), ids: z.array(z.uuid()) }), b); await this.carte.ordonner(c, e, x.quoi, x.ids); }
  @Put("traductions/:sorte/:id/:langue") @HttpCode(204) async traduire(@Ctx() c: Contexte, @Param("e") e: string, @Param("sorte") sorte: string, @Param("id") id: string, @Param("langue") langue: string, @Body() b: unknown) {
    await this.carte.traduire(c, e, lire(z.enum(["plat", "categorie"]), sorte), id, langue, lire(z.object({ nom: z.string(), description: z.string().optional() }), b));
  }
  @Get("corbeille") corbeille(@Ctx() c: Contexte, @Param("e") e: string) { return this.carte.corbeille(c, e); }
  @Post("corbeille/:p/restaurer") @HttpCode(204) async restaurer(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string) { await this.carte.restaurerPlat(c, e, p); }
  @Put("plats/:p/epuise") @HttpCode(204) async epuiser(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) {
    await this.carte.epuiser(c, e, p, lire(z.object({ epuise: z.boolean() }), b).epuise);
  }
  @Put("plats/:p/reactivation") @HttpCode(200) reactiver(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) {
    return this.carte.reactiver(c, e, p, lire(z.object({ ingredientId: z.uuid(), message: z.string(), remplacantId: z.uuid().nullish() }), b));
  }
  @Delete("plats/:p/reactivation/:i") @HttpCode(204) async annuler(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Param("i") i: string) { await this.carte.annulerReactivation(c, e, p, i); }
}

@Module({})
export class CarteModule {
  static avec(carte: Carte) { return { module: CarteModule, controllers: [CarteHttp], providers: [{ provide: CARTE_SERVICE, useValue: carte }] }; }
}
