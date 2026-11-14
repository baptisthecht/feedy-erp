/** La façade HTTP de la Paie, du Groupe, des Connexions, des Plateformes de livraison et des Marques virtuelles. Aucune règle ici. */
import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Module, Param, Patch, Post, Put, Query, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import { FORMAT_GENERIQUE } from "./paie.calcul.js";
import type { Reseau } from "./index.js";

export const RESEAU_SERVICES = Symbol("RESEAU");

const entier = z.coerce.number().int(), jour = z.string().optional(), periode = z.object({ du: jour, au: jour });
const horaires = z.record(z.string(), z.array(z.tuple([z.string(), z.string()]))).nullable();
const commande = z.object({ reference: z.string(), client: z.object({ nom: z.string().optional(), telephone: z.string().optional() }).optional(),
  lignes: z.array(z.object({ platId: z.uuid(), quantite: z.number().int(), options: z.array(z.string()).optional(), note: z.string().optional() })), total: z.number().int().nullish(), enseigneId: z.uuid().nullish() });
interface Reponse { set(entetes: Record<string, string>): unknown }

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class ReseauHttp {
  constructor(@Inject(RESEAU_SERVICES) private readonly r: Reseau) {}

  // ---------- Paie (A30)
  @Get("paie/format") format(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.paie.reglages(c, e).then(() => FORMAT_GENERIQUE); }
  @Get("paie/reglages") reglagesPaie(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.paie.reglages(c, e); }
  @Put("paie/reglages") @HttpCode(204) async reglerPaie(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.r.paie.regler(c, e, lire(z.object({ prestataire: z.string().nullish(), format: z.string().optional() }), b)); }
  @Get("paie/mois/:m") recapitulatif(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string) { return this.r.paie.recapitulatif(c, e, m); }
  @Get("paie/mois/:m/controle") controle(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string) { return this.r.paie.controle(c, e, m); }
  @Get("paie/mois/:m/historique") historiquePaie(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string) { return this.r.paie.historique(c, e, m); }
  @Get("paie/mois/:m/export") async exportPaie(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string, @Res({ passthrough: true }) rep: Reponse) {
    const f = await this.r.paie.exporter(c, e, m);
    rep.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${f.nom}"`, "X-Feedy-Format": `${f.format.nom}-${f.format.version}`, "X-Feedy-Provisoire": String(f.provisoire) });
    return f.csv;
  }
  @Post("paie/mois/:m/cloture") @HttpCode(200) cloturer(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string) { return this.r.paie.cloturer(c, e, m); }
  @Post("paie/mois/:m/reouverture") @HttpCode(204) async rouvrir(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string, @Body() b: unknown) { await this.r.paie.rouvrir(c, e, m, lire(z.object({ motif: z.string() }), b).motif); }
  @Get("paie/mois/:m/variables") variables(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string) { return this.r.paie.variables(c, e, m); }
  @Post("paie/variables") async ajouterVariable(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.r.paie.ajouterVariable(c, e, lire(z.object({ ficheId: z.uuid(), mois: z.string(), sorte: z.enum(["nuit", "ferie", "repas", "prime"]), quantite: z.number().int(), libelle: z.string().optional() }), b)) };
  }
  @Delete("paie/variables/:v") @HttpCode(204) async supprimerVariable(@Ctx() c: Contexte, @Param("e") e: string, @Param("v") v: string) { await this.r.paie.supprimerVariable(c, e, v); }

  // ---------- Groupe (A44)
  @Get("groupe/etablissements") groupeEtablissements(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.groupe.etablissements(c, e); }
  @Get("groupe/comparaison") comparaison(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) {
    const { etablissements, ...d } = lire(periode.extend({ compare: z.enum(["precedente", "semaine", "annee"]).optional(), etablissements: z.string().optional() }), q);
    return this.r.groupe.comparer(c, e, { ...d, etablissements: etablissements ? etablissements.split(",").filter(Boolean) : undefined });
  }
  @Post("groupe/copie-de-carte") @HttpCode(200) copierCarte(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.r.groupe.copierCarte(c, e, lire(z.object({ de: z.uuid(), vers: z.uuid(), platIds: z.array(z.uuid()).optional() }), b)); }
  @Post("groupe/prix") @HttpCode(200) pousserPrix(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.r.groupe.pousserPrix(c, e, lire(z.object({ nom: z.string(), prixSurPlace: z.number().int().optional(), prixEmporter: z.number().int().nullable().optional(), prixLivraison: z.number().int().nullable().optional(), vers: z.array(z.uuid()) }), b));
  }

  // ---------- Connexions (A52)
  @Get("connexions") connexions(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.connexions.liste(c, e); }
  @Get("connexions/catalogue") catalogue(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.connexions.catalogue(c, e); }
  @Get("connexions/jetons") jetons(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.connexions.jetons(c, e); }
  @Post("connexions/jetons") creerJeton(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.r.connexions.creerJeton(c, e, lire(z.object({ nom: z.string(), portee: z.enum(["lecture", "ecriture"]) }), b)); }
  @Delete("connexions/jetons/:j") @HttpCode(204) async revoquerJeton(@Ctx() c: Contexte, @Param("e") e: string, @Param("j") j: string) { await this.r.connexions.revoquerJeton(c, e, j); }
  @Get("connexions/evenements") evenements(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.connexions.catalogue(c, e).then(() => this.r.connexions.typesDisponibles()); }
  @Get("connexions/abonnements") abonnements(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.connexions.abonnements(c, e); }
  @Post("connexions/abonnements") creerAbonnement(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.r.connexions.creerAbonnement(c, e, lire(z.object({ url: z.string(), types: z.array(z.string()) }), b)); }
  @Delete("connexions/abonnements/:a") @HttpCode(204) async supprimerAbonnement(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { await this.r.connexions.supprimerAbonnement(c, e, a); }
  @Post("connexions/abonnements/:a/reprise") @HttpCode(204) async reprendre(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { await this.r.connexions.reprendre(c, e, a); }
  @Get("connexions/abonnements/:a/envois") envois(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { return this.r.connexions.envois(c, e, a); }
  @Post("connexions/:k/coupure") @HttpCode(204) async couper(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { await this.r.connexions.couper(c, e, k); }
  @Post("connexions/:k/retablissement") @HttpCode(204) async retablir(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { await this.r.connexions.retablir(c, e, k, lire(z.object({ accord: z.boolean() }), b)); }

  // ---------- Plateformes de livraison (A06)
  @Get("plateformes") plateformes(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.plateformes.liste(c, e); }
  @Get("plateformes/disponibles") disponibles(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.plateformes.disponibles(c, e); }
  @Get("plateformes/chiffres") chiffresPlateformes(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.r.plateformes.chiffres(c, e, lire(periode, q)); }
  @Get("plateformes/commandes") commandesPlateformes(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.r.plateformes.commandes(c, e, lire(z.object({ statut: z.enum(["recue", "acceptee", "refusee"]).optional() }), q)); }
  @Post("plateformes/commandes/:p/acceptation") @HttpCode(200) accepter(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) { return this.r.plateformes.accepter(c, e, p, lire(z.object({ delaiMinutes: z.number().int().optional() }), b ?? {})); }
  @Post("plateformes/commandes/:p/refus") @HttpCode(200) refuser(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) { return this.r.plateformes.refuser(c, e, p, lire(z.object({ raison: z.string() }), b)); }
  @Post("plateformes/livraisons/:k/remise") @HttpCode(204) async remettre(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { await this.r.plateformes.remettre(c, e, k); }
  @Post("plateformes") relier(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.r.plateformes.relier(c, e, lire(z.object({ plateforme: z.string(), libelle: z.string().optional(), commissionBp: z.number().int().optional(), delaiPreparation: z.number().int().optional(), acceptationAuto: z.boolean().optional(), avecCarte: z.boolean().optional(), accord: z.boolean() }), b));
  }
  @Patch("plateformes/:p") @HttpCode(204) async reglerPlateforme(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) {
    await this.r.plateformes.regler(c, e, p, lire(z.object({ commissionBp: z.number().int().optional(), delaiPreparation: z.number().int().optional(), acceptationAuto: z.boolean().optional() }), b));
  }
  @Get("plateformes/:p/carte") cartePlateforme(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string) { return this.r.plateformes.carteDe(c, e, p); }
  @Put("plateformes/:p/plats/:plat") @HttpCode(204) async reglerPlat(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Param("plat") plat: string, @Body() b: unknown) {
    await this.r.plateformes.reglerPlat(c, e, p, { platId: plat, ...lire(z.object({ prix: z.number().int().optional(), propose: z.boolean().optional() }), b) });
  }
  @Post("plateformes/:p/pause") @HttpCode(204) async pause(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) { await this.r.plateformes.mettreEnPause(c, e, p, lire(z.object({ raison: z.string().optional() }), b ?? {})); }
  @Post("plateformes/:p/reprise") @HttpCode(204) async reprise(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string) { await this.r.plateformes.reprendre(c, e, p); }
  @Post("plateformes/:p/commande-d-essai") simuler(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) { return this.r.plateformes.simulerCommande(c, e, p, lire(commande, b)); }

  // ---------- Marques virtuelles (A47)
  @Get("marques") enseignes(@Ctx() c: Contexte, @Param("e") e: string) { return this.r.marques.liste(c, e); }
  @Get("marques/chiffres") chiffresMarques(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.r.marques.chiffres(c, e, lire(periode, q)); }
  @Get("marques/bons") bonsMarques(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.r.marques.bons(c, e, lire(z.object({ poste: z.string().optional() }), q)); }
  @Post("marques") async creerEnseigne(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.r.marques.creer(c, e, lire(z.object({ nom: z.string(), horaires: horaires.optional(), emballage: z.string().nullish(), consignes: z.string().nullish(), plateformes: z.array(z.string()).optional() }), b)) };
  }
  @Patch("marques/:m") @HttpCode(204) async modifierEnseigne(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string, @Body() b: unknown) {
    await this.r.marques.modifier(c, e, m, lire(z.object({ nom: z.string().optional(), horaires: horaires.optional(), emballage: z.string().nullish(), consignes: z.string().nullish(), plateformes: z.array(z.string()).optional(), active: z.boolean().optional() }), b));
  }
  @Get("marques/:m/carte") carteEnseigne(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string) { return this.r.marques.carteDe(c, e, m); }
  @Put("marques/:m/plats/:plat") @HttpCode(204) async reglerPlatEnseigne(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string, @Param("plat") plat: string, @Body() b: unknown) {
    await this.r.marques.reglerPlat(c, e, m, { platId: plat, ...lire(z.object({ nom: z.string().optional(), prix: z.number().int().optional() }), b) });
  }
  @Delete("marques/:m/plats/:plat") @HttpCode(204) async retirerPlatEnseigne(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string, @Param("plat") plat: string) { await this.r.marques.retirerPlat(c, e, m, plat); }
  @Post("marques/:m/commandes") commanderEnseigne(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string, @Body() b: unknown) {
    return this.r.marques.commander(c, e, m, lire(z.object({ canal: z.enum(["livraison", "emporter"]).optional(), client: z.object({ nom: z.string().optional(), telephone: z.string().optional() }).optional(),
      lignes: z.array(z.object({ platId: z.uuid(), quantite: z.number().int().optional(), options: z.array(z.string()).optional(), note: z.string().optional() })) }), b));
  }
}

/** Ce que voit un développeur avec son jeton : de quel établissement il s'agit, avec quelle portée. Les autres routes de l'interface de programmation restent à écrire. */
@Controller("developpeurs")
class DeveloppeursHttp {
  constructor(@Inject(RESEAU_SERVICES) private readonly r: Reseau) {}
  @Get("moi") async moi(@Headers("authorization") a?: string) {
    const j = await this.r.connexions.verifierJeton(a?.startsWith("Bearer ") ? a.slice(7) : undefined);
    return { etablissementId: j.etablissementId, portee: j.portee };
  }
}

@Module({})
export class ReseauModule {
  static avec(r: Reseau) { return { module: ReseauModule, controllers: [ReseauHttp, DeveloppeursHttp], providers: [{ provide: RESEAU_SERVICES, useValue: r }] }; }
}
