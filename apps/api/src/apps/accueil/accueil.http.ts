/** La façade HTTP de l'accueil : Clients, Réservations, File d'attente. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Accueil } from "./index.js";

export const ACCUEIL = Symbol("ACCUEIL");
const id = (x: string) => lire(z.uuid(), x);
const nombre = (x?: string) => (x === undefined ? undefined : Number(x));
const fiche = z.object({ nom: z.string().optional(), email: z.string().nullish(), telephone: z.string().nullish(), allergies: z.string().nullish(), preferences: z.string().nullish(), etiquettes: z.array(z.string()).optional() });
const accords = z.object({ email: z.boolean().optional(), sms: z.boolean().optional() }).optional();
const reservation = z.object({ nom: z.string(), couverts: z.number().int(), date: z.string(), heure: z.string(), email: z.string().nullish(), telephone: z.string().nullish(), demandes: z.string().nullish(), accords, listeAttente: z.boolean().optional() });
const changement = z.object({ couverts: z.number().int().optional(), date: z.string().optional(), heure: z.string().optional(), demandes: z.string().nullish(), listeAttente: z.boolean().optional() });
const inscription = z.object({ nom: z.string(), couverts: z.number().int(), telephone: z.string().nullish(), accordSms: z.boolean().optional() });

@Controller("etablissements/:e/clients") @UseGuards(GardeCompte)
class ClientsHttp {
  constructor(@Inject(ACCUEIL) private readonly a: Accueil) {}

  @Get() liste(@Ctx() c: Contexte, @Param("e") e: string, @Query("recherche") recherche?: string) { return this.a.clients.liste(c, e, { recherche }); }
  @Post() async creer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.a.clients.creer(c, e, lire(fiche, b)) }; }
  @Get(":f") voir(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { return this.a.clients.fiche(c, e, id(f)); }
  @Patch(":f") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { await this.a.clients.modifier(c, e, id(f), lire(fiche, b)); }
  @Post(":f/notes") async noter(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { return { id: await this.a.clients.ajouterNote(c, e, id(f), lire(z.object({ texte: z.string() }), b).texte) }; }
  @Delete(":f/notes/:n") @HttpCode(204) async retirerNote(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Param("n") n: string) { await this.a.clients.retirerNote(c, e, id(f), id(n)); }
  @Put(":f/consentements/:canal") @HttpCode(204) async consentir(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Param("canal") canal: string, @Body() b: unknown) {
    await this.a.clients.consentir(c, e, id(f), lire(z.enum(["email", "sms"]), canal), lire(z.object({ accord: z.boolean() }), b).accord);
  }
  @Post(":f/fusion") @HttpCode(204) async fusionner(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { await this.a.clients.fusionner(c, e, id(f), lire(z.object({ doublonId: z.uuid() }), b).doublonId); }
  @Get(":f/export") exporter(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { return this.a.clients.exporter(c, e, id(f)); }
  @Delete(":f") @HttpCode(204) async effacer(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { await this.a.clients.effacer(c, e, id(f)); }
}

@Controller("etablissements/:e/reservations") @UseGuards(GardeCompte)
class ReservationsHttp {
  constructor(@Inject(ACCUEIL) private readonly a: Accueil) {}

  @Get() carnet(@Ctx() c: Contexte, @Param("e") e: string, @Query("date") date?: string) { return this.a.reservations.carnet(c, e, date); }
  @Get("adresse") adresse(@Ctx() c: Contexte, @Param("e") e: string) { return this.a.reservations.adresse(c, e); }
  @Get("creneaux") creneaux(@Ctx() c: Contexte, @Param("e") e: string, @Query("date") date: string, @Query("couverts") couverts?: string) { return this.a.reservations.creneaux(c, e, date, nombre(couverts) ?? 2); }
  @Post() reserver(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.a.reservations.reserver(c, e, lire(reservation.extend({ tableId: z.uuid().nullish(), forcer: z.boolean().optional() }), b)); }
  @Get(":r") voir(@Ctx() c: Contexte, @Param("e") e: string, @Param("r") r: string) { return this.a.reservations.reservation(c, e, id(r)); }
  @Patch(":r") modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("r") r: string, @Body() b: unknown) { return this.a.reservations.modifier(c, e, id(r), lire(changement.extend({ nom: z.string().optional() }), b)); }
  @Put(":r/table") placer(@Ctx() c: Contexte, @Param("e") e: string, @Param("r") r: string, @Body() b: unknown) { const x = lire(z.object({ tableId: z.uuid(), forcer: z.boolean().optional() }), b); return this.a.reservations.placer(c, e, id(r), x.tableId, { forcer: x.forcer }); }
  @Put(":r/etat") marquer(@Ctx() c: Contexte, @Param("e") e: string, @Param("r") r: string, @Body() b: unknown) { return this.a.reservations.marquer(c, e, id(r), lire(z.object({ etat: z.enum(["arrivee", "absente", "annulee", "confirmee"]) }), b).etat); }
}

@Controller("etablissements/:e/file-d-attente") @UseGuards(GardeCompte)
class FileHttp {
  constructor(@Inject(ACCUEIL) private readonly a: Accueil) {}

  @Get() liste(@Ctx() c: Contexte, @Param("e") e: string) { return this.a.file.liste(c, e); }
  @Get("adresse") adresse(@Ctx() c: Contexte, @Param("e") e: string) { return this.a.file.adresse(c, e); }
  @Post() inscrire(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.a.file.inscrire(c, e, lire(inscription, b)); }
  @Post(":i/prevenir") @HttpCode(200) prevenir(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string, @Body() b: unknown) { return this.a.file.prevenir(c, e, id(i), lire(z.object({ tableId: z.uuid().optional() }), b ?? {}).tableId); }
  @Post(":i/installer") @HttpCode(204) async installer(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string) { await this.a.file.installer(c, e, id(i)); }
  @Delete(":i") @HttpCode(204) async annuler(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string) { await this.a.file.annuler(c, e, id(i)); }
}

/** Côté clients : pas de compte, pas de session. L'identifiant public de l'établissement est la seule clé ; un lien ou un jeton de suivi désigne une réservation ou une place. */
@Controller("r/:jeton")
class PublicHttp {
  constructor(@Inject(ACCUEIL) private readonly a: Accueil) {}

  @Get() page(@Param("jeton") j: string) { return this.a.reservations.page(j); }
  @Get("creneaux") creneaux(@Param("jeton") j: string, @Query("date") date: string, @Query("couverts") couverts?: string) { return this.a.reservations.creneauxPublics(j, date, nombre(couverts) ?? 2); }
  @Post("reservations") reserver(@Param("jeton") j: string, @Body() b: unknown) { return this.a.reservations.reserverEnLigne(j, lire(reservation.extend({ politiqueAcceptee: z.boolean().optional() }), b)); }
  @Get("reservations/:lien") voir(@Param("jeton") j: string, @Param("lien") lien: string) { return this.a.reservations.voirParLien(j, lien); }
  @Patch("reservations/:lien") modifier(@Param("jeton") j: string, @Param("lien") lien: string, @Body() b: unknown) { return this.a.reservations.modifierParLien(j, lien, lire(changement, b)); }
  @Delete("reservations/:lien") annuler(@Param("jeton") j: string, @Param("lien") lien: string) { return this.a.reservations.annulerParLien(j, lien); }

  @Get("file") apercu(@Param("jeton") j: string, @Query("couverts") couverts?: string) { return this.a.file.apercu(j, nombre(couverts)); }
  @Post("file") inscrire(@Param("jeton") j: string, @Body() b: unknown) { return this.a.file.inscrireEnLigne(j, lire(inscription, b)); }
  @Get("file/:suivi") suivre(@Param("jeton") j: string, @Param("suivi") suivi: string) { return this.a.file.suivre(j, suivi); }
  @Delete("file/:suivi") @HttpCode(204) async quitter(@Param("jeton") j: string, @Param("suivi") suivi: string) { await this.a.file.quitter(j, suivi); }
}

@Module({})
export class AccueilModule {
  static avec(accueil: Accueil) { return { module: AccueilModule, controllers: [ClientsHttp, ReservationsHttp, FileHttp, PublicHttp], providers: [{ provide: ACCUEIL, useValue: accueil }] }; }
}
