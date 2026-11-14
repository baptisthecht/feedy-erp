/** La façade HTTP de Chiffres, Contrôle, Analyse de la carte et Brief du jour. Aucune règle ici. */
import { Body, Controller, Get, HttpCode, Inject, Module, Post, Param, Query, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { AnalyseDeLaCarte } from "./analyse.js";
import type { BriefDuJour } from "./brief.js";
import type { Chiffres } from "./chiffres.js";
import type { Controle } from "./controle.js";

export const GESTION_SERVICES = Symbol("GESTION");
export interface Gestion { chiffres: Chiffres; controle: Controle; analyse: AnalyseDeLaCarte; brief: BriefDuJour }

const jour = z.string().optional(), periode = z.object({ du: jour, au: jour }), sorte = z.enum(["matin", "soir"]), entier = z.coerce.number().int();
const demande = periode.extend({ compare: z.enum(["precedente", "semaine", "annee"]).optional(), du2: jour, au2: jour });
const filtre = periode.extend({ jour, heure: entier.min(0).max(23).optional(), service: z.enum(["midi", "soir"]).optional(), canal: z.string().optional(), zone: z.string().optional(), categorie: z.string().optional(),
  platId: z.uuid().optional(), serveurId: z.string().optional(), moyen: z.string().optional(), tauxTva: entier.optional() });
interface Reponse { set(entetes: Record<string, string>): unknown }
const fichier = (rep: Reponse, f: { nom: string; csv: string }) => { rep.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${f.nom}"` }); return f.csv; };

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class GestionHttp {
  constructor(@Inject(GESTION_SERVICES) private readonly g: Gestion) {}

  // ---------- Chiffres
  @Get("chiffres") chiffres(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.g.chiffres.voir(c, e, lire(demande, q)); }
  @Get("chiffres/jour") jour(@Ctx() c: Contexte, @Param("e") e: string) { return this.g.chiffres.jour(c, e); }
  @Get("chiffres/additions") additions(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.g.chiffres.additions(c, e, lire(filtre, q)); }
  @Get("chiffres/export") async exportChiffres(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown, @Res({ passthrough: true }) rep: Reponse) { return fichier(rep, await this.g.chiffres.exporter(c, e, lire(periode.extend({ vue: z.string().optional() }), q))); }

  // ---------- Contrôle
  @Get("controle") controle(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.g.controle.voir(c, e, lire(periode, q)); }
  @Get("controle/export") async exportControle(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown, @Res({ passthrough: true }) rep: Reponse) { return fichier(rep, await this.g.controle.exporter(c, e, lire(periode, q))); }
  @Post("controle/rapport") @HttpCode(200) rapport(@Ctx() c: Contexte, @Param("e") e: string) { return this.g.controle.envoyerRapport(c, e); }

  // ---------- Analyse de la carte
  @Get("analyse-de-la-carte") analyse(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.g.analyse.voir(c, e, lire(periode, q)); }
  @Get("analyse-de-la-carte/prix") prix(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.g.analyse.prix(c, e, lire(periode.extend({ platId: z.uuid(), prix: entier }), q)); }
  @Get("analyse-de-la-carte/export") async exportAnalyse(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown, @Res({ passthrough: true }) rep: Reponse) { return fichier(rep, await this.g.analyse.exporter(c, e, lire(periode, q))); }

  // ---------- Brief du jour
  @Get("brief") brief(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.g.brief.voir(c, e, lire(z.object({ sorte, jour }), q)); }
  @Get("briefs") briefs(@Ctx() c: Contexte, @Param("e") e: string) { return this.g.brief.liste(c, e); }
  @Post("brief/envoyer") @HttpCode(200) envoyer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.g.brief.envoyer(c, e, lire(z.object({ sorte, jour }), b)); }
}

@Module({})
export class GestionModule {
  static avec(gestion: Gestion) { return { module: GestionModule, controllers: [GestionHttp], providers: [{ provide: GESTION_SERVICES, useValue: gestion }] }; }
}
