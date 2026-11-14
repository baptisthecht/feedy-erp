/**
 * La façade HTTP de la vente hors de la table : Commande en ligne (équipe, et public par le lien du restaurant et le lien de suivi),
 * Écran commande prête (équipe, et affichage public par le jeton de l'écran), Écran du passe (équipe). Aucune règle ici.
 */
import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, type MessageEvent, Module, type OnModuleDestroy, type OnModuleInit, Param, Post, Put, Query, Sse, UseGuards } from "@nestjs/common";
import { Observable } from "rxjs";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Flux, Message } from "../../socle/flux.js";
import type { Ecrans } from "./ecrans.js";
import type { EnLigne } from "./en-ligne.js";
import { concerneLesCommandes } from "./vue.js";

export const VENTE = Symbol("VENTE");
export interface Vente { enLigne: EnLigne; ecrans: Ecrans; flux: Flux }

const centimes = z.number().int().min(0);
const ligne = z.object({ platId: z.uuid(), quantite: z.number().int().optional(), options: z.array(z.uuid()).optional(), note: z.string().max(300).optional() });
const commande = z.object({
  mode: z.enum(["retrait", "livraison"]), lignes: z.array(ligne), client: z.object({ nom: z.string(), telephone: z.string(), email: z.string() }),
  pour: z.object({ date: z.string(), heure: z.string() }).nullish(), adresse: z.object({ rue: z.string(), codePostal: z.string(), ville: z.string().optional() }).optional(), allergies: z.string().optional(),
  // les formules commandées : un plat choisi à chaque étape
  formules: z.array(z.object({ formuleId: z.uuid(), quantite: z.number().int().optional(), choix: z.array(z.object({ etapeId: z.uuid(), platId: z.uuid(), options: z.array(z.uuid()).optional() })) })).optional(),
});
const reglages = z.object({
  retrait: z.boolean(), livraison: z.boolean(), delaiPreparation: z.number().int(), delaiLivraison: z.number().int(), pasCreneau: z.number().int(), parCreneau: z.number().int().nullable(), joursAvance: z.number().int(), minimum: centimes,
  zones: z.array(z.object({ nom: z.string(), codesPostaux: z.array(z.string()), frais: centimes, minimum: centimes.optional() })), acceptation: z.enum(["auto", "manuelle"]),
}).partial();

/**
 * Un flux public : la personne n'apprend que « quelque chose a changé » (un mot), jamais le détail. Un battement toutes les 15 secondes garde le flux ouvert.
 * « ou » dit, pour chaque changement de l'établissement, le mot à envoyer, ou rien.
 */
function fluxPublic<T>(flux: Flux, trouver: () => Promise<T>, etablissement: (x: T) => string, mot: (m: Message, x: T) => string | null) {
  return new Observable<MessageEvent>((o) => {
    let fin = () => {}, ferme = false;
    const battement = setInterval(() => o.next({ data: { type: "battement" } }), 15000);
    trouver().then((x) => {
      if (ferme) return;
      o.next({ data: { type: "connecte" } });
      fin = flux.abonner(etablissement(x), (m) => { const type = mot(m, x); if (type) o.next({ data: { type } }); });
    }, (e) => o.error(e));
    return () => { ferme = true; fin(); clearInterval(battement); };
  });
}

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class VenteHttp {
  constructor(@Inject(VENTE) private readonly v: Vente) {}

  // ---------- Commande en ligne
  @Get("commande-en-ligne") reglages(@Ctx() c: Contexte, @Param("e") e: string) { return this.v.enLigne.reglages(c, e); }
  @Put("commande-en-ligne/reglages") regler(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.v.enLigne.regler(c, e, lire(reglages, b)); }
  @Post("commande-en-ligne/pause") @HttpCode(200) pause(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.v.enLigne.pause(c, e, lire(z.object({ minutes: z.number().int().optional() }), b ?? {}).minutes); }
  @Delete("commande-en-ligne/pause") @HttpCode(200) reprendre(@Ctx() c: Contexte, @Param("e") e: string) { return this.v.enLigne.reprendre(c, e); }
  @Get("commande-en-ligne/commandes") commandes(@Ctx() c: Contexte, @Param("e") e: string) { return this.v.enLigne.commandes(c, e); }
  @Post("commande-en-ligne/commandes/:c/accepter") @HttpCode(204) async accepter(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string) { await this.v.enLigne.accepter(c, e, id); }
  @Post("commande-en-ligne/commandes/:c/refuser") @HttpCode(204) async refuser(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { await this.v.enLigne.refuser(c, e, id, lire(z.object({ raison: z.string().optional() }), b ?? {}).raison); }
  @Post("commande-en-ligne/commandes/:c/remettre") @HttpCode(204) async remettre(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string) { await this.v.enLigne.remettre(c, e, id); }

  // ---------- Écran commande prête
  @Get("commandes-pretes") pretes(@Ctx() c: Contexte, @Param("e") e: string) { return this.v.ecrans.pretes(c, e); }
  @Put("commandes-pretes/reglages") reglerEcran(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.v.ecrans.reglerEcran(c, e, lire(z.object({ afficher: z.enum(["numero", "prenom"]).optional(), son: z.boolean().optional() }), b)); }
  @Post("commandes-pretes/:c/retirer") @HttpCode(204) async retirer(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string) { await this.v.ecrans.retirer(c, e, id); }

  // ---------- Écran du passe
  @Get("passe") passe(@Ctx() c: Contexte, @Param("e") e: string) { return this.v.ecrans.passe(c, e); }
}

/** La page de commande du restaurant : pas de compte, pas de session. Le lien du restaurant est la seule clé. */
@Controller("c/:lien")
class BoutiqueHttp {
  constructor(@Inject(VENTE) private readonly v: Vente) {}
  @Get() boutique(@Param("lien") l: string, @Query("langue") langue?: string) { return this.v.enLigne.boutique(l, langue && /^[a-z]{2}$/.test(langue) ? langue : undefined); }
  @Post("commandes") commander(@Param("lien") l: string, @Body() b: unknown) { return this.v.enLigne.commander(l, lire(commande, b)); }
  /** « carte » : un plat a changé (épuisé, rupture, prix). « ouverture » : le restaurant a mis les commandes en pause, les a reprises ou a changé ses réglages. */
  @Sse("flux") flux(@Param("lien") l: string) {
    return fluxPublic(this.v.flux, () => this.v.enLigne.etablissementDe(l), (e) => e, (m) => (m.type.startsWith("carte.") ? "carte" : m.type === "commande-en-ligne.ouverture.changee" ? "ouverture" : null));
  }
}
/** Le suivi d'une commande par son client : le lien de suivi est la seule clé, et il ne montre que cette commande. */
@Controller("suivi/:jeton")
class SuiviHttp {
  constructor(@Inject(VENTE) private readonly v: Vente) {}
  @Get() suivi(@Param("jeton") j: string) { return this.v.enLigne.suivi(j); }
  @Post("paiement") recommencer(@Param("jeton") j: string) { return this.v.enLigne.recommencerPaiement(j); }
  @Post("paiement/confirmer") @HttpCode(200) confirmer(@Param("jeton") j: string) { return this.v.enLigne.confirmerPaiement(j); }
  @Post("paiement/simuler") @HttpCode(204) async simuler(@Param("jeton") j: string, @Body() b: unknown) { await this.v.enLigne.simuler(j, lire(z.object({ resultat: z.enum(["reussi", "echoue"]) }), b).resultat); }
  @Sse("flux") flux(@Param("jeton") j: string) {
    return fluxPublic(this.v.flux, () => this.v.enLigne.commandeDe(j), (x) => x.etablissementId, (m, x) => (m.donnees.commandeId === x.commandeId ? "commande" : null));
  }
}
/** L'écran « commande prête », posé en salle : le jeton de l'écran est la seule clé. */
@Controller("pretes/:jeton")
class EcranHttp {
  constructor(@Inject(VENTE) private readonly v: Vente) {}
  @Get() ecran(@Param("jeton") j: string) { return this.v.ecrans.ecran(j); }
  @Sse("flux") flux(@Param("jeton") j: string) {
    return fluxPublic(this.v.flux, () => this.v.ecrans.etablissementDe(j), (e) => e, (m) => (concerneLesCommandes(m.type) ? "commandes" : null));
  }
}

/** Fait partir à l'heure les commandes pour plus tard, tant que le serveur tourne. */
@Injectable()
class Horloge implements OnModuleInit, OnModuleDestroy {
  private minuterie: ReturnType<typeof setInterval> | null = null;
  constructor(@Inject(VENTE) private readonly v: Vente) {}
  onModuleInit() { this.minuterie = setInterval(() => void this.v.enLigne.tour().catch((e) => console.error(e)), 20000); this.minuterie.unref(); }
  onModuleDestroy() { if (this.minuterie) clearInterval(this.minuterie); }
}

@Module({})
export class VenteModule {
  static avec(vente: Vente) { return { module: VenteModule, controllers: [VenteHttp, BoutiqueHttp, SuiviHttp, EcranHttp], providers: [{ provide: VENTE, useValue: vente }, Horloge] }; }
}
