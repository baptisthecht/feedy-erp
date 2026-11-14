/** La façade HTTP de la Caisse. Aucune règle ici. */
import { Body, Controller, Get, HttpCode, Inject, Module, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Caisse } from "./caisse.js";

export const CAISSE_SERVICE = Symbol("CAISSE");
const centimes = z.number().int();
const paiement = z.object({ moyen: z.string(), montant: centimes, pourboire: centimes.optional(), remis: centimes.optional() });
const ligne = z.object({ platId: z.uuid(), quantite: z.number().int().optional(), options: z.array(z.uuid()).optional(), note: z.string().optional(), cle: z.string().optional() });
const reglages = z.object({ moyens: z.array(z.string()).optional(), fondDeCaisse: centimes.optional(), heureCloture: z.string().optional(), entete: z.string().optional(), pied: z.string().optional() });

@Controller("etablissements/:e/caisse") @UseGuards(GardeCompte)
class CaisseHttp {
  constructor(@Inject(CAISSE_SERVICE) private readonly c: Caisse) {}
  @Get("reglages") reglages(@Ctx() x: Contexte, @Param("e") e: string) { return this.c.reglages(x, e); }
  @Put("reglages") regler(@Ctx() x: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.c.regler(x, e, lire(reglages, b)); }

  @Post("sessions") ouvrirSession(@Ctx() x: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.c.ouvrirSession(x, e, lire(z.object({ fond: centimes.optional(), poste: z.string().optional() }), b ?? {})); }
  @Get("sessions") sessions(@Ctx() x: Contexte, @Param("e") e: string) { return this.c.sessions(x, e); }
  @Get("sessions/en-cours") enCours(@Ctx() x: Contexte, @Param("e") e: string, @Query("session") s?: string) { return this.c.sessionEnCours(x, e, s); }
  @Post("sessions/:s/fermer") @HttpCode(200) fermer(@Ctx() x: Contexte, @Param("e") e: string, @Param("s") s: string, @Body() b: unknown) { return this.c.fermerSession(x, e, s, lire(z.object({ compte: centimes, note: z.string().optional() }), b)); }

  @Post("comptoir") comptoir(@Ctx() x: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.c.comptoir(x, e, lire(z.object({ lignes: z.array(ligne), lieu: z.enum(["sur-place", "emporter"]).optional(), paiements: z.array(paiement).optional(), sessionId: z.uuid().optional() }), b));
  }
  @Post("commandes/:c/encaisser") encaisser(@Ctx() x: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return this.c.encaisser(x, e, id, lire(z.object({ paiements: z.array(paiement), sessionId: z.uuid().optional() }), b)); }

  @Get("tickets") tickets(@Ctx() x: Contexte, @Param("e") e: string, @Query("limite") l?: string) { return this.c.tickets(x, e, { limite: l ? Number(l) : undefined }); }
  @Get("tickets/:t") ticket(@Ctx() x: Contexte, @Param("e") e: string, @Param("t") t: string) { return this.c.ticket(x, e, t); }
  @Post("tickets/:t/annuler") annuler(@Ctx() x: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) { return this.c.annuler(x, e, t, lire(z.object({ raison: z.string() }), b).raison); }
  @Post("tickets/:t/rembourser") rembourser(@Ctx() x: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) { return this.c.rembourser(x, e, t, lire(z.object({ montant: centimes, moyen: z.string(), raison: z.string() }), b)); }
  @Post("tickets/:t/duplicata") duplicata(@Ctx() x: Contexte, @Param("e") e: string, @Param("t") t: string) { return this.c.duplicata(x, e, t); }

  @Post("mouvements") mouvement(@Ctx() x: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.c.mouvement(x, e, lire(z.object({ sorte: z.enum(["apport", "retrait"]), montant: centimes, raison: z.string(), sessionId: z.uuid().optional() }), b)); }
  @Post("tiroir/ouvrir") @HttpCode(200) tiroir(@Ctx() x: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.c.ouvrirTiroir(x, e, lire(z.object({ raison: z.string().optional() }), b ?? {}).raison); }

  @Get("rapports/x") rapportX(@Ctx() x: Contexte, @Param("e") e: string, @Query("session") s?: string) { return this.c.rapportX(x, e, { sessionId: s }); }
  @Post("rapports/z") cloturer(@Ctx() x: Contexte, @Param("e") e: string) { return this.c.cloturerJournee(x, e); }
  @Get("rapports/z") clotures(@Ctx() x: Contexte, @Param("e") e: string) { return this.c.clotures(x, e); }
  @Get("rapports/z/:z") cloture(@Ctx() x: Contexte, @Param("e") e: string, @Param("z") id: string) { return this.c.cloture(x, e, id); }
  @Get("export") exporter(@Ctx() x: Contexte, @Param("e") e: string) { return this.c.exporter(x, e); }
}
@Module({})
export class CaisseModule {
  static avec(c: Caisse) { return { module: CaisseModule, controllers: [CaisseHttp], providers: [{ provide: CAISSE_SERVICE, useValue: c }] }; }
}
