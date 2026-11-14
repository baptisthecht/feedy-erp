/** La façade HTTP des Factures. Aucune règle ici. */
import { Body, Controller, Get, HttpCode, Inject, Module, Param, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Factures } from "./factures.js";

export const FACTURES_SERVICE = Symbol("FACTURES");
const client = z.object({ nom: z.string(), adresse: z.string().nullish(), codePostal: z.string().nullish(), ville: z.string().nullish(), pays: z.string().length(2).nullish(), numeroTva: z.string().nullish(), email: z.string().nullish() });

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class FacturesHttp {
  constructor(@Inject(FACTURES_SERVICE) private readonly f: Factures) {}
  @Get("factures") liste(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.liste(c, e); }
  @Get("factures/:f") detail(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { return this.f.detail(c, e, f); }
  @Post("commandes/:c/facture") emettre(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return this.f.emettre(c, e, id, lire(client, b)); }
  @Post("factures/:f/avoir") avoir(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { return this.f.avoir(c, e, f, lire(z.object({ raison: z.string() }), b).raison); }
  @Post("factures/:f/envoyer") @HttpCode(200) envoyer(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { return this.f.envoyer(c, e, f, lire(z.object({ email: z.string().optional() }), b ?? {}).email); }
}
@Module({})
export class FacturesModule {
  static avec(f: Factures) { return { module: FacturesModule, controllers: [FacturesHttp], providers: [{ provide: FACTURES_SERVICE, useValue: f }] }; }
}
