/** La façade HTTP de l'Abonnement. Aucune règle ici. L'impayé n'a pas de route : ce sera le prestataire de paiement qui l'appellera. */
import { Body, Controller, Get, HttpCode, Inject, Module, Param, Post, Put, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Abonnement } from "./abonnement.js";

export const ABONNEMENT_SERVICE = Symbol("ABONNEMENT");
interface Reponse { set(entetes: Record<string, string>): unknown }
const couper = z.object({ couper: z.boolean().optional() }), avec = z.object({ avecCeQuIlFaut: z.boolean().optional() });

@Controller("etablissements/:e/abonnement") @UseGuards(GardeCompte)
class AbonnementHttp {
  constructor(@Inject(ABONNEMENT_SERVICE) private readonly a: Abonnement) {}
  @Get() etat(@Ctx() c: Contexte, @Param("e") e: string) { return this.a.etat(c, e); }
  @Get("offres") offres(@Ctx() c: Contexte, @Param("e") e: string) { return this.a.offres(c, e); }
  @Post("essai") demarrerEssai(@Ctx() c: Contexte, @Param("e") e: string) { return this.a.demarrerEssai(c, e); }
  @Put("forfait") @HttpCode(200) forfait(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { const x = lire(couper.extend({ forfait: z.string() }), b); return this.a.choisirForfait(c, e, x.forfait, x); }
  /** « apps » : les clés des neuf apps (caisse, qr-a-table, vente-a-emporter, reservations, fidelisation, cuisine, equipe, pilotage, reseau). */
  @Put("apps") @HttpCode(200) apps(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { const x = lire(couper.extend({ apps: z.array(z.string()) }), b); return this.a.choisirApps(c, e, x.apps, x); }
  @Post("apps/:cle/activer") @HttpCode(200) activer(@Ctx() c: Contexte, @Param("e") e: string, @Param("cle") cle: string, @Body() b: unknown) { return this.a.activerApp(c, e, cle, lire(avec, b ?? {})); }
  @Post("apps/:cle/couper") @HttpCode(200) couper(@Ctx() c: Contexte, @Param("e") e: string, @Param("cle") cle: string) { return this.a.couperApp(c, e, cle); }
  @Post("resiliation") @HttpCode(200) resilier(@Ctx() c: Contexte, @Param("e") e: string) { return this.a.resilier(c, e); }
  @Get("export") async exporter(@Ctx() c: Contexte, @Param("e") e: string, @Res({ passthrough: true }) rep: Reponse) {
    const x = await this.a.exporterDonnees(c, e);
    rep.set({ "Content-Disposition": `attachment; filename="feedy-donnees-${x.genereLe.slice(0, 10)}.json"` });
    return x;
  }
}
@Module({})
export class AbonnementModule {
  static avec(a: Abonnement) { return { module: AbonnementModule, controllers: [AbonnementHttp], providers: [{ provide: ABONNEMENT_SERVICE, useValue: a }] }; }
}
