/** La façade HTTP de la Comptabilité. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Post, Put, Query, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Compta } from "./compta.js";

export const COMPTA_SERVICE = Symbol("COMPTA");
const jour = z.string().optional(), demande = z.object({ du: jour, au: jour, mois: jour }), compte = z.object({ cle: z.string(), numero: z.string(), libelle: z.string() });
interface Reponse { set(entetes: Record<string, string>): unknown }

@Controller("etablissements/:e/comptabilite") @UseGuards(GardeCompte)
class ComptaHttp {
  constructor(@Inject(COMPTA_SERVICE) private readonly c: Compta) {}
  @Get("journal") journal(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.c.journal(c, e, lire(demande, q)); }
  @Get("ecritures") ecritures(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.c.ecritures(c, e, lire(demande, q)); }
  @Get("export") async exporter(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown, @Res({ passthrough: true }) rep: Reponse) {
    const f = await this.c.exporter(c, e, lire(demande.extend({ format: z.string().optional() }), q));
    rep.set({ "Content-Type": f.type, "Content-Disposition": `attachment; filename="${f.nom}"` });
    return f.contenu;
  }
  @Get("comptes") comptes(@Ctx() c: Contexte, @Param("e") e: string) { return this.c.comptes(c, e); }
  @Put("comptes") @HttpCode(204) async regler(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.c.regler(c, e, lire(compte, b)); }
  @Delete("comptes") @HttpCode(204) async retirer(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { await this.c.retirer(c, e, lire(z.object({ cle: z.string() }), q).cle); }
  @Get("clotures") clotures(@Ctx() c: Contexte, @Param("e") e: string) { return this.c.clotures(c, e); }
  @Post("clotures") cloturer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.c.cloturer(c, e, lire(z.object({ mois: z.string() }), b).mois); }
  @Get("clotures/:mois/controle") controler(@Ctx() c: Contexte, @Param("e") e: string, @Param("mois") mois: string) { return this.c.controler(c, e, mois); }
}
@Module({})
export class ComptaModule {
  static avec(c: Compta) { return { module: ComptaModule, controllers: [ComptaHttp], providers: [{ provide: COMPTA_SERVICE, useValue: c }] }; }
}
