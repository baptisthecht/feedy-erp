/** La façade HTTP des réglages : pays, matériel, import. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire, SOCLE } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable } from "../../socle/erreurs.js";
import type { Socle } from "../../socle/index.js";
import { analyser, type Import } from "./import.js";
import type { Materiel } from "./materiel.js";
import { reglesDuPays } from "./pays.js";

export const REGLAGES = Symbol("REGLAGES");
export interface Reglages { materiel: Materiel; import: Import }

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class ReglagesHttp {
  constructor(@Inject(REGLAGES) private readonly r: Reglages, @Inject(SOCLE) private readonly s: Socle) {}

  @Get("pays") async pays(@Ctx() c: Contexte, @Param("e") e: string) {
    const etab = (await this.s.comptes.etablissements(c)).find((x) => x.id === e);
    if (!etab) throw introuvable("Cet établissement");
    return reglesDuPays(etab.pays);
  }

  @Get("appareils") appareils(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.materiel.liste(c, e); }
  @Post("appareils") ajouter(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.r.materiel.ajouter(c, e, lire(z.object({ nom: z.string(), sorte: z.enum(["imprimante", "ecran-cuisine", "tablette", "telephone", "terminal"]), usage: z.enum(["tickets", "bons-cuisine", "bons-bar"]).optional(), postes: z.array(z.string()).optional(), adresse: z.string().optional() }), b));
  }
  @Patch("appareils/:a") @HttpCode(204) async reglerAppareil(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string, @Body() b: unknown) {
    await this.r.materiel.regler(c, e, a, lire(z.object({ nom: z.string().optional(), usage: z.enum(["tickets", "bons-cuisine", "bons-bar"]).optional(), postes: z.array(z.string()).optional(), adresse: z.string().optional() }), b));
  }
  @Delete("appareils/:a") @HttpCode(204) async retirer(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { await this.r.materiel.retirer(c, e, a); }
  @Post("appareils/:a/tester") @HttpCode(204) async tester(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { await this.r.materiel.tester(c, e, a); }
  @Post("commandes/:c/ticket") @HttpCode(200) ticket(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string) { return this.r.materiel.imprimerTicket(c, e, id); }

  /** Lit un texte ou un tableur et propose des plats. Rien n'est enregistré à cette étape. */
  @Post("import/analyser") @HttpCode(200) analyser(@Body() b: unknown) { return analyser(lire(z.object({ texte: z.string().max(200_000) }), b).texte); }
  @Post("import") importer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.r.import.importer(c, e, lire(z.object({ lignes: z.array(z.object({ nom: z.string(), prix: z.number().int().min(0), categorie: z.string().nullish(), description: z.string().optional() })).max(500) }), b).lignes);
  }
}
/** Une imprimante vient chercher son travail avec son jeton. */
@Controller("appareils/:jeton")
class AppareilsHttp {
  constructor(@Inject(REGLAGES) private readonly r: Reglages) {}
  @Post("presence") @HttpCode(200) presence(@Param("jeton") j: string, @Body() b: unknown) { return this.r.materiel.presenter(j, lire(z.object({ imprimes: z.array(z.number().int()).optional() }), b ?? {})); }
}

@Module({})
export class ReglagesModule {
  static avec(r: Reglages) { return { module: ReglagesModule, controllers: [ReglagesHttp, AppareilsHttp], providers: [{ provide: REGLAGES, useValue: r }] }; }
}
