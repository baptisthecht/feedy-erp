/** La façade HTTP des quatre apps de métier : Livraison, Borne de commande, Hôtels, Site du restaurant. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { BorneDeCommande } from "./borne.js";
import type { Hotels } from "./hotels.js";
import type { Livraison } from "./livraison.js";
import type { SiteDuRestaurant } from "./site.js";

export const METIERS = Symbol("METIERS");
export interface Metiers { livraison: Livraison; borne: BorneDeCommande; hotels: Hotels; site: SiteDuRestaurant }

const langue = (l?: string) => (l && /^[a-z]{2}$/.test(l) ? l : undefined);
const ligne = z.object({ platId: z.uuid(), quantite: z.number().int().optional(), options: z.array(z.uuid()).optional(), note: z.string().max(300).optional(), cle: z.string().max(80).optional() });
const formule = z.object({ formuleId: z.uuid(), quantite: z.number().int().optional(), choix: z.array(z.object({ etapeId: z.uuid(), platId: z.uuid(), options: z.array(z.uuid()).optional() })), note: z.string().max(300).optional(), cle: z.string().max(80).optional() });
const moyen = z.enum(["especes", "carte"]);
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const jour = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const annonce = z.object({ sorte: z.enum(["fermeture", "soiree", "menu", "info"]).optional(), titre: z.string(), texte: z.string().optional(), debut: jour.nullish(), fin: jour.nullish() });
const reglagesSite = z.object({
  slug: z.string().nullish(), actif: z.boolean(), domaine: z.string().nullish(), logo: z.string().nullish(), presentation: z.string(), histoire: z.string(), cuisine: z.string().nullish(),
  equipe: z.array(z.object({ nom: z.string(), role: z.string().optional(), photo: z.string().optional() })), photos: z.array(z.object({ url: z.string(), legende: z.string().optional() })),
  pages: z.array(z.string()), langues: z.array(z.string()), traductions: z.record(z.string(), z.object({ presentation: z.string().optional(), histoire: z.string().optional(), description: z.string().optional() })),
}).partial();

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class MetiersHttp {
  constructor(@Inject(METIERS) private readonly m: Metiers) {}

  // ---------- Livraison
  @Get("livraison/livreurs") livreurs(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.livraison.livreurs(c, e); }
  @Post("livraison/livreurs") ajouterLivreur(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.m.livraison.ajouterLivreur(c, e, lire(z.object({ ficheId: z.uuid(), vehicule: z.string().optional() }), b)); }
  @Delete("livraison/livreurs/:l") @HttpCode(204) async retirerLivreur(@Ctx() c: Contexte, @Param("e") e: string, @Param("l") l: string) { await this.m.livraison.retirerLivreur(c, e, l); }
  @Get("livraison/reglages") reglagesLivraison(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.livraison.reglages(c, e); }
  @Put("livraison/reglages") reglerLivraison(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.m.livraison.regler(c, e, lire(z.object({ parTournee: z.number().int(), delaiParCourse: z.number().int() }).partial(), b)); }
  @Get("livraison/a-livrer") aLivrer(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.livraison.aLivrer(c, e); }
  @Get("livraison/tournees") tournees(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.livraison.tournees(c, e); }
  @Post("livraison/commandes/:c/attribuer") attribuer(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return this.m.livraison.attribuer(c, e, id, lire(z.object({ livreurId: z.uuid(), tourneeId: z.uuid().optional() }), b)); }
  @Post("livraison/tournees") creerTournee(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.m.livraison.creerTournee(c, e, lire(z.object({ livreurId: z.uuid(), commandeIds: z.array(z.uuid()) }), b)); }
  @Get("livraison/mes-courses") mesCourses(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.livraison.mesCourses(c, e); }
  @Put("livraison/courses/:k/arrivee") @HttpCode(204) async arrivee(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { await this.m.livraison.estimer(c, e, k, lire(z.object({ arrivee: instant }), b).arrivee); }
  @Post("livraison/courses/:k/partir") @HttpCode(200) partirCourse(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { return this.m.livraison.partir(c, e, { courseId: k }); }
  @Post("livraison/tournees/:t/partir") @HttpCode(200) partirTournee(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string) { return this.m.livraison.partir(c, e, { tourneeId: t }); }
  @Post("livraison/courses/:k/livrer") @HttpCode(200) livrer(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { return this.m.livraison.livrer(c, e, k, lire(z.object({ code: z.string().optional(), note: z.string().optional(), moyen: moyen.optional() }), b ?? {})); }
  @Post("livraison/courses/:k/encaisser") @HttpCode(200) encaisser(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { return this.m.livraison.encaisser(c, e, k, lire(z.object({ moyen }), b).moyen); }
  @Post("livraison/courses/:k/echec") @HttpCode(204) async echec(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { await this.m.livraison.echec(c, e, k, lire(z.object({ raison: z.string() }), b).raison); }

  // ---------- Borne de commande
  @Get("bornes") bornes(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.borne.liste(c, e); }
  @Post("bornes") ajouterBorne(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.m.borne.ajouter(c, e, lire(z.object({ nom: z.string() }), b)); }
  @Get("bornes/reglages") reglagesBorne(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.borne.reglages(c, e); }
  @Put("bornes/reglages") reglerBorne(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.m.borne.regler(c, e, lire(z.object({ suggestions: z.boolean(), langues: z.array(z.string()), inactiviteSecondes: z.number().int(), surPlace: z.boolean(), aEmporter: z.boolean() }).partial(), b));
  }
  @Put("bornes/:a/service") @HttpCode(204) async service(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string, @Body() b: unknown) { await this.m.borne.mettreHorsService(c, e, a, lire(z.object({ horsService: z.boolean(), message: z.string().optional() }), b)); }

  // ---------- Hôtels
  @Get("hotels/chambres") chambres(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.hotels.chambres(c, e); }
  @Post("hotels/chambres") ajouterChambre(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.m.hotels.ajouterChambre(c, e, lire(z.object({ numero: z.string() }), b)); }
  @Delete("hotels/chambres/:h") @HttpCode(204) async retirerChambre(@Ctx() c: Contexte, @Param("e") e: string, @Param("h") h: string) { await this.m.hotels.retirerChambre(c, e, h); }
  @Get("hotels/sejours") sejours(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.hotels.sejours(c, e); }
  @Post("hotels/sejours") ouvrirSejour(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.m.hotels.ouvrirSejour(c, e, lire(z.object({ chambreId: z.uuid(), client: z.string(), arrivee: jour, depart: jour, formule: z.enum(["chambre-seule", "petit-dejeuner", "demi-pension", "pension-complete"]).optional(), personnes: z.number().int().optional() }), b));
  }
  @Post("hotels/sejours/:s/terminer") @HttpCode(204) async terminer(@Ctx() c: Contexte, @Param("e") e: string, @Param("s") s: string) { await this.m.hotels.terminerSejour(c, e, s); }
  @Get("hotels/sejours/:s/note") note(@Ctx() c: Contexte, @Param("e") e: string, @Param("s") s: string) { return this.m.hotels.note(c, e, s); }
  @Get("hotels/compris") compris(@Ctx() c: Contexte, @Param("e") e: string, @Query("du") du: string, @Query("au") au: string) { return this.m.hotels.compris(c, e, du, au); }
  @Get("hotels/commandes") commandesHotel(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.hotels.commandes(c, e); }
  @Get("hotels/reglages") reglagesHotel(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.hotels.reglages(c, e); }
  @Put("hotels/reglages") reglerHotel(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.m.hotels.regler(c, e, lire(z.object({ logicielRelie: z.boolean() }).partial(), b)); }
  @Post("commandes/:c/porter-chambre") @HttpCode(200) porter(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return this.m.hotels.porter(c, e, id, lire(z.object({ chambre: z.string(), nom: z.string() }), b)); }
  @Post("hotels/commandes/:c/servir") @HttpCode(204) async servir(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string) { await this.m.hotels.servir(c, e, id); }

  // ---------- Site du restaurant
  @Get("site") siteReglages(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.site.reglages(c, e); }
  @Put("site") @HttpCode(204) async reglerSite(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.m.site.regler(c, e, lire(reglagesSite, b)); }
  @Get("site/adresse") slug(@Ctx() c: Contexte, @Param("e") e: string, @Query("slug") slug: string) { return this.m.site.slugDisponible(c, e, slug ?? ""); }
  @Get("site/apercu") apercu(@Ctx() c: Contexte, @Param("e") e: string, @Query("langue") l?: string) { return this.m.site.apercu(c, e, langue(l)); }
  @Get("site/annonces") annonces(@Ctx() c: Contexte, @Param("e") e: string) { return this.m.site.annonces(c, e); }
  @Post("site/annonces") publierAnnonce(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.m.site.publierAnnonce(c, e, lire(annonce, b)); }
  @Patch("site/annonces/:a") @HttpCode(204) async modifierAnnonce(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string, @Body() b: unknown) { await this.m.site.modifierAnnonce(c, e, a, lire(annonce.partial(), b)); }
  @Delete("site/annonces/:a") @HttpCode(204) async retirerAnnonce(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { await this.m.site.retirerAnnonce(c, e, a); }
}

/** Le suivi d'une livraison par son client : le lien de la course est la seule clé, et il ne montre que cette course. */
@Controller("livraison/:jeton")
class SuiviLivraisonHttp {
  constructor(@Inject(METIERS) private readonly m: Metiers) {}
  @Get() suivi(@Param("jeton") j: string) { return this.m.livraison.suivi(j); }
}
/** La borne : pas de compte, pas de session. Le jeton de l'appareil est la seule clé. */
@Controller("borne/:jeton")
class BorneHttp {
  constructor(@Inject(METIERS) private readonly m: Metiers) {}
  @Get() page(@Param("jeton") j: string, @Query("langue") l?: string) { return this.m.borne.page(j, langue(l)); }
  @Get("suggestions") suggestions(@Param("jeton") j: string, @Query("plat") plat?: string | string[], @Query("langue") l?: string) { return this.m.borne.suggestions(j, [plat ?? []].flat(), langue(l)); }
  @Post("commandes") commander(@Param("jeton") j: string, @Body() b: unknown) {
    return this.m.borne.commander(j, lire(z.object({ lieu: z.enum(["sur-place", "emporter"]), lignes: z.array(ligne), formules: z.array(formule).optional(), langue: z.string().length(2).optional() }), b));
  }
  @Post("commandes/:c/paiement/confirmer") @HttpCode(200) confirmer(@Param("jeton") j: string, @Param("c") c: string) { return this.m.borne.confirmerPaiement(j, c); }
  @Post("commandes/:c/paiement/simuler") @HttpCode(204) async simuler(@Param("jeton") j: string, @Param("c") c: string, @Body() b: unknown) { await this.m.borne.simuler(j, c, lire(z.object({ resultat: z.enum(["reussi", "echoue"]) }), b).resultat); }
  @Post("commandes/:c/annuler") @HttpCode(204) async annuler(@Param("jeton") j: string, @Param("c") c: string) { await this.m.borne.annuler(j, c); }
}
/** Le code QR de la chambre : le jeton de la chambre est la seule clé. */
@Controller("hotel/:jeton")
class ChambreHttp {
  constructor(@Inject(METIERS) private readonly m: Metiers) {}
  @Get() page(@Param("jeton") j: string, @Query("langue") l?: string) { return this.m.hotels.page(j, langue(l)); }
  @Post("commandes") commander(@Param("jeton") j: string, @Body() b: unknown) {
    return this.m.hotels.commander(j, lire(z.object({ lieu: z.enum(["chambre", "restaurant"]), repas: z.enum(["petit-dejeuner", "dejeuner", "diner"]).optional(), lignes: z.array(ligne), formules: z.array(formule).optional() }), b));
  }
  @Get("commandes/:c") etat(@Param("jeton") j: string, @Param("c") c: string) { return this.m.hotels.etat(j, c); }
  @Post("commandes/:c/porter") @HttpCode(200) porter(@Param("jeton") j: string, @Param("c") c: string, @Body() b: unknown) { return this.m.hotels.porterParLeClient(j, c, lire(z.object({ chambre: z.string(), nom: z.string() }), b)); }
}
/** Le site du restaurant : pas de compte, l'adresse du site est la seule clé. */
@Controller("site/:slug")
class SitePublicHttp {
  constructor(@Inject(METIERS) private readonly m: Metiers) {}
  @Get() page(@Param("slug") s: string, @Query("langue") l?: string) { return this.m.site.page(s, langue(l)); }
}

@Module({})
export class MetiersModule {
  static avec(m: Metiers) { return { module: MetiersModule, controllers: [MetiersHttp, SuiviLivraisonHttp, BorneHttp, ChambreHttp, SitePublicHttp], providers: [{ provide: METIERS, useValue: m }] }; }
}
