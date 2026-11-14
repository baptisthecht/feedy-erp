/** La façade HTTP des Avis. Aucune règle ici. */
import { Body, Controller, Get, HttpCode, Inject, Module, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Avis } from "./avis.js";

export const AVIS_SERVICE = Symbol("AVIS");
const periode = z.object({ du: z.string().optional(), au: z.string().optional() });
const reglages = z.object({ delaiJours: z.number().optional(), heure: z.number().optional(), seuilAlerte: z.number().optional(), sujet: z.string().nullish(), message: z.string().nullish(), lienGoogle: z.string().nullish() });

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class AvisHttp {
  constructor(@Inject(AVIS_SERVICE) private readonly a: Avis) {}
  @Get("avis") tableau(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.a.tableau(c, e, lire(periode, q)); }
  @Get("avis-reglages") reglages(@Ctx() c: Contexte, @Param("e") e: string) { return this.a.reglages(c, e); }
  @Put("avis-reglages") @HttpCode(204) async regler(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.a.regler(c, e, lire(reglages, b)); }
  @Post("avis/:id/reponse") @HttpCode(204) async repondre(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { await this.a.repondre(c, e, id, lire(z.object({ texte: z.string() }), b).texte); }
  @Get("avis/:id/modeles") modeles(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { return this.a.modeles(c, e, id); }
}

/** Côté client : pas de compte, pas de session. Le lien reçu par e-mail est la seule clé, et il ne sert qu'une fois. */
@Controller("avis/:jeton")
class AvisPublicHttp {
  constructor(@Inject(AVIS_SERVICE) private readonly a: Avis) {}
  @Get() page(@Param("jeton") j: string) { return this.a.page(j); }
  @Post() @HttpCode(200) recevoir(@Param("jeton") j: string, @Body() b: unknown) { return this.a.recevoir(j, lire(z.object({ note: z.unknown(), commentaire: z.string().nullish() }), b)); }
}
@Module({})
export class AvisModule {
  static avec(a: Avis) { return { module: AvisModule, controllers: [AvisHttp, AvisPublicHttp], providers: [{ provide: AVIS_SERVICE, useValue: a }] }; }
}
