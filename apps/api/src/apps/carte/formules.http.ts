/** La façade HTTP des menus et formules. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Formules } from "./formules.js";

export const FORMULES_SERVICE = Symbol("FORMULES");
const centimes = z.number().int().min(0);
const formule = z.object({
  nom: z.string(), description: z.string().optional(), prixSurPlace: centimes, prixEmporter: centimes.nullish(), prixLivraison: centimes.nullish(), enVente: z.boolean().optional(),
  disponibilite: z.object({ jours: z.array(z.number().int()).optional(), de: z.string().optional(), a: z.string().optional() }).nullish(),
  etapes: z.array(z.object({ nom: z.string(), choix: z.number().int().optional(), plats: z.array(z.object({ platId: z.uuid(), supplement: centimes.optional() })) })).optional(),
});

@Controller("etablissements/:e/carte/formules") @UseGuards(GardeCompte)
class FormulesHttp {
  constructor(@Inject(FORMULES_SERVICE) private readonly formules: Formules) {}

  @Get() liste(@Ctx() c: Contexte, @Param("e") e: string) { return this.formules.liste(c, e); }
  @Get("corbeille") corbeille(@Ctx() c: Contexte, @Param("e") e: string) { return this.formules.corbeille(c, e); }
  @Post("corbeille/:f/restaurer") @HttpCode(204) async restaurer(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { await this.formules.restaurer(c, e, f); }
  @Post() async creer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.formules.creer(c, e, lire(formule, b)) }; }
  @Get(":f") voir(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { return this.formules.voir(c, e, f); }
  @Patch(":f") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { await this.formules.modifier(c, e, f, lire(formule.partial(), b)); }
  @Delete(":f") @HttpCode(204) async supprimer(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { await this.formules.supprimer(c, e, f); }
}

@Module({})
export class FormulesModule {
  static avec(formules: Formules) { return { module: FormulesModule, controllers: [FormulesHttp], providers: [{ provide: FORMULES_SERVICE, useValue: formules }] }; }
}
