/** La façade HTTP de la salle (équipe) et du côté clients (public, par le jeton de la table). Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, type MessageEvent, Module, Param, Patch, Post, Put, Query, Sse, UseGuards } from "@nestjs/common";
import { Observable } from "rxjs";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable } from "../../socle/erreurs.js";
import type { Flux } from "../../socle/flux.js";
import type { Addition } from "./addition.js";
import type { Clients } from "./clients.js";
import type { Commandes } from "./commandes.js";
import type { Plan } from "./plan.js";
import type { Service } from "./service.js";

export const SALLE = Symbol("SALLE");
export interface Salle { plan: Plan; commandes: Commandes; addition: Addition; clients: Clients; service: Service; flux: Flux }

const centimes = z.number().int().min(0);
const formule = z.object({ formuleId: z.uuid(), quantite: z.number().int().optional(), choix: z.array(z.object({ etapeId: z.uuid(), platId: z.uuid(), options: z.array(z.uuid()).optional() })), note: z.string().optional(), couvert: z.number().int().optional(), cle: z.string().max(80).optional() });
const ligne = z.object({ platId: z.uuid(), quantite: z.number().int().optional(), options: z.array(z.uuid()).optional(), note: z.string().optional(), couvert: z.number().int().optional(), cle: z.string().max(80).optional() });
/** Un battement toutes les 15 secondes garde le flux ouvert à travers les relais, qui coupent une connexion silencieuse. */
const battre = (o: { next(m: MessageEvent): void }) => { const b = setInterval(() => o.next({ data: { type: "battement" } }), 15000); return () => clearInterval(b); };
const versSse = (abonner: (envoyer: (m: object) => void) => () => void) => new Observable<MessageEvent>((o) => { o.next({ data: { type: "connecte" } }); const finAbo = abonner((m) => o.next({ data: m })), finBat = battre(o); return () => { finAbo(); finBat(); }; });

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class SalleHttp {
  constructor(@Inject(SALLE) private readonly s: Salle) {}

  // ---------- Temps réel et vue d'ensemble
  @Sse("flux") flux(@Ctx() c: Contexte, @Param("e") e: string) {
    if (!c.etablissements.has(e)) throw introuvable("Cet établissement");
    return versSse((envoyer) => this.s.flux.abonner(e, envoyer));
  }
  @Get("service") service(@Ctx() c: Contexte, @Param("e") e: string, @Query("mesTables") mes?: string) { return this.s.service.vue(c, e, { mesTables: mes === "1" }); }
  @Post("appels/:a/traiter") @HttpCode(204) async appel(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { await this.s.service.traiterAppel(c, e, a); }

  // ---------- Plan de salle
  @Get("plan") plan(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.plan.plan(c, e); }
  @Post("plan/zones") async zone(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.s.plan.creerZone(c, e, lire(z.object({ nom: z.string() }), b).nom) }; }
  @Post("plan/tables") table(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.s.plan.creerTable(c, e, lire(z.object({ nom: z.string(), places: z.number().int().optional(), zoneId: z.uuid().nullish(), forme: z.enum(["ronde", "carree", "rectangle", "comptoir"]).optional(), x: z.number().int().optional(), y: z.number().int().optional() }), b));
  }
  @Patch("plan/tables/:t") @HttpCode(204) async modifierTable(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) {
    await this.s.plan.modifierTable(c, e, t, lire(z.object({ nom: z.string().optional(), places: z.number().int().optional(), zoneId: z.uuid().nullish(), x: z.number().int().optional(), y: z.number().int().optional(), forme: z.enum(["ronde", "carree", "rectangle", "comptoir"]).optional() }), b));
  }
  @Delete("plan/tables/:t") @HttpCode(204) async supprimerTable(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string) { await this.s.plan.supprimerTable(c, e, t); }
  @Post("plan/tables/:t/ouvrir") async ouvrir(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) { return { commandeId: await this.s.plan.ouvrir(c, e, t, lire(z.object({ couverts: z.number().int() }), b).couverts) }; }

  // ---------- Prise de commande
  @Get("commandes/:c") commande(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string) { return this.s.commandes.commande(c, e, id); }
  @Patch("commandes/:c") @HttpCode(204) async regler(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) {
    await this.s.commandes.reglerCommande(c, e, id, lire(z.object({ couverts: z.number().int().min(1).optional(), allergies: z.string().nullish() }), b));
  }
  @Post("commandes/:c/lignes") async ajouter(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return { id: await this.s.commandes.ajouter(c, e, id, lire(ligne, b)) }; }
  @Post("commandes/:c/formules") async ajouterFormule(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { const ids = await this.s.commandes.ajouterFormule(c, e, id, lire(formule, b)); return { id: ids[0], ids }; }
  @Delete("commandes/:c/formules/:f") @HttpCode(204) async retirerFormule(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Param("f") f: string, @Body() b: unknown) {
    await this.s.commandes.retirerFormule(c, e, id, f, lire(z.object({ raison: z.string().optional() }), b ?? {}).raison);
  }
  @Patch("commandes/:c/lignes/:l") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Param("l") l: string, @Body() b: unknown) {
    await this.s.commandes.modifier(c, e, id, l, lire(z.object({ quantite: z.number().int().optional(), note: z.string().nullish(), couvert: z.number().int().nullish() }), b));
  }
  @Delete("commandes/:c/lignes/:l") @HttpCode(204) async retirer(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Param("l") l: string, @Body() b: unknown) {
    await this.s.commandes.retirer(c, e, id, l, lire(z.object({ raison: z.string().optional() }), b ?? {}).raison);
  }
  @Post("commandes/:c/envoyer") @HttpCode(200) envoyer(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return this.s.commandes.envoyer(c, e, id, lire(z.object({ lignes: z.array(z.uuid()).optional() }), b ?? {}).lignes); }
  @Post("commandes/:c/servir") @HttpCode(204) async servir(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { await this.s.commandes.servir(c, e, id, lire(z.object({ lignes: z.array(z.uuid()) }), b).lignes); }
  @Post("commandes/:c/changer-de-table") @HttpCode(204) async changer(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { await this.s.plan.changerDeTable(c, e, id, lire(z.object({ tableId: z.uuid() }), b).tableId); }
  @Post("commandes/:c/tables") @HttpCode(204) async joindre(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { await this.s.plan.joindre(c, e, id, lire(z.object({ tableId: z.uuid() }), b).tableId); }
  @Post("commandes/:c/tables/:t/separer") @HttpCode(200) separer(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Param("t") t: string, @Body() b: unknown) {
    return this.s.plan.separer(c, e, id, t, lire(z.object({ lignes: z.array(z.uuid()).optional(), couverts: z.number().int().optional() }), b ?? {}));
  }
  @Post("commandes/:c/liberer") @HttpCode(204) async liberer(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { await this.s.plan.liberer(c, e, id, lire(z.object({ abandonnerNonEnvoye: z.boolean().optional() }), b ?? {})); }

  // ---------- Écran cuisine
  @Get("cuisine/bons") bons(@Ctx() c: Contexte, @Param("e") e: string, @Query("poste") poste?: string) { return this.s.commandes.bons(c, e, { poste: poste || undefined }); }
  @Post("cuisine/avancer") @HttpCode(204) async avancer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    const x = lire(z.object({ lignes: z.array(z.uuid()).min(1), etat: z.enum(["en-preparation", "prete", "envoyee"]) }), b);
    await this.s.commandes.avancer(c, e, x.lignes, x.etat);
  }

  // ---------- Addition
  @Post("commandes/:c/paiements") @HttpCode(200) encaisser(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) {
    return this.s.addition.encaisser(c, e, id, lire(z.object({ montant: centimes, moyen: z.string().optional(), pourboire: centimes.optional() }), b));
  }
  @Post("commandes/:c/paiements/:p/rembourser") @HttpCode(204) async rembourser(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Param("p") p: string, @Body() b: unknown) { await this.s.addition.rembourser(c, e, id, p, lire(z.object({ raison: z.string() }), b).raison); }
  @Post("commandes/:c/remises") @HttpCode(204) async remise(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) {
    await this.s.addition.remise(c, e, id, lire(z.object({ sorte: z.enum(["pourcent", "montant"]), valeur: z.number().int(), raison: z.string() }), b));
  }
  @Put("commandes/:c/lignes/:l/offert") @HttpCode(204) async offrir(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Param("l") l: string, @Body() b: unknown) { await this.s.addition.offrir(c, e, id, l, lire(z.object({ raison: z.string() }), b).raison); }
}

/** Côté clients : pas de compte, pas de session. Le jeton du code QR est la seule clé. */
@Controller("t/:jeton")
class ClientsHttp {
  constructor(@Inject(SALLE) private readonly s: Salle) {}

  @Get() carte(@Param("jeton") j: string, @Query("langue") langue?: string) { return this.s.clients.carteDe(j, langue && /^[a-z]{2}$/.test(langue) ? langue : undefined); }
  @Get("etat") etat(@Param("jeton") j: string) { return this.s.clients.etat(j); }
  @Post("panier") async ajouter(@Param("jeton") j: string, @Body() b: unknown) { return { id: await this.s.clients.ajouter(j, lire(ligne.extend({ convive: z.string().max(40).optional() }), b)) }; }
  @Post("panier/formules") async ajouterFormule(@Param("jeton") j: string, @Body() b: unknown) { const ids = await this.s.clients.ajouterFormule(j, lire(formule.extend({ convive: z.string().max(40).optional() }), b)); return { id: ids[0], ids }; }
  @Delete("panier/:l") @HttpCode(204) async retirer(@Param("jeton") j: string, @Param("l") l: string) { await this.s.clients.retirer(j, l); }
  @Post("envoyer") @HttpCode(200) envoyer(@Param("jeton") j: string) { return this.s.clients.envoyer(j); }
  @Post("appels") @HttpCode(204) async appeler(@Param("jeton") j: string, @Body() b: unknown) { const x = lire(z.object({ sorte: z.enum(["serveur", "addition", "retour"]), message: z.string().optional() }), b); await this.s.clients.appeler(j, x.sorte, x.message); }
  @Post("paiements") commencer(@Param("jeton") j: string, @Body() b: unknown) { return this.s.clients.commencerPaiement(j, lire(z.object({ montant: centimes, pourboire: centimes.optional(), convive: z.string().max(40).optional() }), b)); }
  @Post("paiements/:p/simuler") @HttpCode(204) async simuler(@Param("jeton") j: string, @Param("p") p: string, @Body() b: unknown) { await this.s.clients.simuler(j, p, lire(z.object({ resultat: z.enum(["reussi", "echoue"]) }), b).resultat); }
  /** Le flux du client : il n'apprend que « quelque chose a changé » pour la carte ou pour sa table, jamais le détail d'une autre table. */
  @Sse("flux") flux(@Param("jeton") j: string) {
    return new Observable<MessageEvent>((o) => {
      let fin = () => {}, ferme = false;
      const finBat = battre(o);
      this.s.clients.tableDe(j).then((t) => {
        if (ferme) return;
        o.next({ data: { type: "connecte" } });
        fin = this.s.flux.abonner(t.etablissementId, (m) => {
          const pourMoi = m.type.startsWith("carte.") || m.donnees.tableId === t.tableId || m.donnees.table === t.table;
          if (pourMoi) o.next({ data: { type: m.type.startsWith("carte.") ? "carte" : "table" } });
        });
      }, (e) => o.error(e));
      return () => { ferme = true; fin(); finBat(); };
    });
  }
  @Post("paiements/:p/recu") @HttpCode(204) async recu(@Param("jeton") j: string, @Param("p") p: string, @Body() b: unknown) { await this.s.clients.envoyerRecu(j, p, lire(z.object({ email: z.string() }), b).email); }
  @Post("paiements/:p/confirmer") @HttpCode(200) confirmer(@Param("jeton") j: string, @Param("p") p: string) { return this.s.clients.confirmerPaiement(j, p); }
}

@Module({})
export class SalleModule {
  static avec(salle: Salle) { return { module: SalleModule, controllers: [SalleHttp, ClientsHttp], providers: [{ provide: SALLE, useValue: salle }] }; }
}
