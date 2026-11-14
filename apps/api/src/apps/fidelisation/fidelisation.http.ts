/** La façade HTTP des quatre apps de fidélisation. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Fidelisation } from "./index.js";

export const FIDELISATION = Symbol("FIDELISATION");
const coordonnees = z.object({ telephone: z.string().nullish(), email: z.string().nullish() });
const carte = z.object({ valeur: z.number(), acheteurNom: z.string().nullish(), acheteurEmail: z.string().nullish(), destinataireNom: z.string().nullish(), destinataireEmail: z.string().nullish(), message: z.string().nullish() });
const campagne = z.object({ nom: z.string(), canal: z.enum(["email", "sms"]), groupe: z.enum(["habitues", "perdus", "anniversaire", "tous"]), parametre: z.number().nullish(), sujet: z.string().optional(), corps: z.string(), automatique: z.boolean().optional(), heure: z.number().optional(), fenetreJours: z.number().optional() });
const soiree = z.object({ titre: z.string(), description: z.string().optional(), debut: z.coerce.date(), menu: z.string(), prix: z.number(), places: z.number(), finVentes: z.coerce.date().optional(),
  options: z.array(z.object({ nom: z.string(), supplement: z.number() })).optional(), regle: z.enum(["remboursable", "non-remboursable"]).optional(), limiteAnnulation: z.coerce.date().nullish() });
const reservation = z.object({ nom: z.string(), email: z.string().nullish(), telephone: z.string().nullish(), places: z.number(), choix: z.array(z.object({ nom: z.string(), quantite: z.number() })).optional(), accords: z.object({ email: z.boolean().optional(), sms: z.boolean().optional() }).optional() });
const demande = z.object({ sorte: z.enum(["groupe", "privatisation", "traiteur"]), nom: z.string(), email: z.string().nullish(), telephone: z.string().nullish(), date: z.string(), heure: z.string().nullish(), convives: z.number(), lieu: z.string().nullish(), message: z.string().nullish() });
const ligne = z.union([z.object({ platId: z.string(), quantite: z.number(), prixUnitaire: z.number().optional() }), z.object({ libelle: z.string(), quantite: z.number(), prixUnitaire: z.number(), taux: z.number() })]);

/** Côté restaurant : il faut être connecté. */
@Controller("etablissements/:e") @UseGuards(GardeCompte)
class FidelisationHttp {
  constructor(@Inject(FIDELISATION) private readonly f: Fidelisation) {}

  // Fidélité et cartes cadeaux
  @Get("fidelite/reglages") reglagesFidelite(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.fidelite.reglages(c, e); }
  @Put("fidelite/reglages") @HttpCode(204) async regler(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    await this.f.fidelite.regler(c, e, lire(z.object({ mode: z.enum(["points", "tampons"]).optional(), pointsParEuro: z.number().optional(), tamponsParVisite: z.number().optional(), visiteMinimum: z.number().optional(), validiteMois: z.number().nullable().optional(), carteValiditeMois: z.number().optional() }), b));
  }
  @Get("fidelite/recompenses") recompenses(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.fidelite.recompenses(c, e); }
  @Post("fidelite/recompenses") async creerRecompense(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.f.fidelite.creerRecompense(c, e, lire(z.object({ nom: z.string(), cout: z.number(), sorte: z.enum(["montant", "pourcent"]), valeur: z.number() }), b)) }; }
  @Delete("fidelite/recompenses/:id") @HttpCode(204) async retirerRecompense(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { await this.f.fidelite.retirerRecompense(c, e, id); }
  @Get("fidelite/carte") carteClient(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.f.fidelite.carte(c, e, lire(z.object({ ficheId: z.string().optional(), telephone: z.string().optional(), email: z.string().optional() }), q)); }
  @Get("fidelite/utilisations") utilisations(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.f.fidelite.utilisations(c, e, lire(z.object({ commandeId: z.string().optional() }), q)); }
  @Post("commandes/:c/fidelite/client") @HttpCode(200) rattacher(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return this.f.fidelite.rattacher(c, e, id, lire(coordonnees.extend({ nom: z.string().nullish() }), b)); }
  @Post("commandes/:c/fidelite/recompense") @HttpCode(200) utiliserRecompense(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return this.f.fidelite.utiliserRecompense(c, e, id, lire(z.object({ ficheId: z.string(), recompenseId: z.string() }), b)); }
  @Post("commandes/:c/carte-cadeau") @HttpCode(200) utiliserCarte(@Ctx() c: Contexte, @Param("e") e: string, @Param("c") id: string, @Body() b: unknown) { return this.f.fidelite.utiliserCarte(c, e, id, lire(z.object({ code: z.string(), montant: z.number().optional() }), b)); }
  @Get("cartes-cadeaux") cartes(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.fidelite.cartes(c, e); }
  @Get("cartes-cadeaux-suivi") suivi(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.f.fidelite.suivi(c, e, lire(z.object({ du: z.coerce.date().optional(), au: z.coerce.date().optional() }), q)); }
  @Post("cartes-cadeaux") vendreCarte(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.f.fidelite.vendreCarte(c, e, lire(carte, b)); }
  @Get("cartes-cadeaux/:id") detailCarte(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { return this.f.fidelite.detailCarte(c, e, id); }
  @Post("cartes-cadeaux/:id/annuler") @HttpCode(204) async annulerCarte(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { await this.f.fidelite.annulerCarte(c, e, id, lire(z.object({ raison: z.string() }), b).raison); }

  // Campagnes
  @Get("campagnes-reglages") reglagesCampagnes(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.campagnes.reglages(c, e); }
  @Put("campagnes-reglages") @HttpCode(204) async reglerCampagnes(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    await this.f.campagnes.regler(c, e, lire(z.object({ expediteurNom: z.string().nullish(), adresseReponse: z.string().nullish(), frequenceMax: z.number().optional(), frequenceJours: z.number().optional() }), b) as never);
  }
  @Get("campagnes-modeles") modeles(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.campagnes.modeles(c, e); }
  @Post("campagnes-modeles") async creerModele(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.f.campagnes.creerModele(c, e, lire(z.object({ nom: z.string(), canal: z.enum(["email", "sms"]), sujet: z.string().optional(), corps: z.string() }), b)) }; }
  @Delete("campagnes-modeles/:id") @HttpCode(204) async supprimerModele(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { await this.f.campagnes.supprimerModele(c, e, id); }
  @Get("campagnes") campagnes(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.campagnes.liste(c, e); }
  @Post("campagnes") async creerCampagne(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.f.campagnes.creer(c, e, lire(campagne, b)) }; }
  @Post("campagnes/estimation") @HttpCode(200) estimerLibre(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.f.campagnes.estimer(c, e, lire(campagne.pick({ canal: true, groupe: true, parametre: true, corps: true, sujet: true }), b)); }
  @Get("campagnes/:id/estimation") estimer(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { return this.f.campagnes.estimer(c, e, { campagneId: id }); }
  @Get("campagnes/:id/resultats") resultats(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { return this.f.campagnes.resultats(c, e, id); }
  @Post("campagnes/:id/programmer") @HttpCode(204) async programmer(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { await this.f.campagnes.programmer(c, e, id, lire(z.object({ quand: z.coerce.date() }), b).quand); }
  @Post("campagnes/:id/envoyer") @HttpCode(200) envoyer(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { return this.f.campagnes.envoyer(c, e, id); }
  @Post("campagnes/:id/activer") @HttpCode(204) async activer(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { await this.f.campagnes.activer(c, e, id); }
  @Post("campagnes/:id/pause") @HttpCode(204) async pause(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { await this.f.campagnes.mettreEnPause(c, e, id); }
  @Post("campagnes/:id/annuler") @HttpCode(204) async annulerCampagne(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { await this.f.campagnes.annuler(c, e, id); }
  @Put("clients/:f/anniversaire") @HttpCode(204) async anniversaire(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") fiche: string, @Body() b: unknown) { await this.f.campagnes.definirAnniversaire(c, e, fiche, lire(z.object({ mois: z.number(), jour: z.number() }), b)); }
  @Delete("clients/:f/anniversaire") @HttpCode(204) async retirerAnniversaire(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") fiche: string) { await this.f.campagnes.definirAnniversaire(c, e, fiche, null); }

  // Soirées à thème
  @Get("soirees") soirees(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.soirees.liste(c, e); }
  @Post("soirees") creerSoiree(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.f.soirees.creer(c, e, lire(soiree, b)); }
  @Post("soirees/valider") @HttpCode(200) valider(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.f.soirees.valider(c, e, lire(z.object({ code: z.string() }), b).code); }
  @Patch("soirees/:id") @HttpCode(204) async modifierSoiree(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) {
    await this.f.soirees.modifier(c, e, id, lire(z.object({ titre: z.string().optional(), description: z.string().optional(), menu: z.string().optional(), places: z.number().optional(), finVentes: z.coerce.date().optional(), prix: z.number().optional() }), b));
  }
  @Post("soirees/:id/publier") @HttpCode(200) publier(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { return this.f.soirees.publier(c, e, id); }
  @Get("soirees/:id/participants") participants(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { return this.f.soirees.participants(c, e, id); }
  @Post("soirees/:id/annuler") @HttpCode(200) annulerSoiree(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { return this.f.soirees.annuler(c, e, id, lire(z.object({ raison: z.string() }), b).raison); }
  @Post("soirees/:id/reporter") @HttpCode(200) reporter(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { return this.f.soirees.reporter(c, e, id, lire(z.object({ debut: z.coerce.date() }), b).debut); }
  @Post("soiree-billets/:b/rembourser") @HttpCode(200) rembourserBillet(@Ctx() c: Contexte, @Param("e") e: string, @Param("b") b: string, @Body() corps: unknown) { return this.f.soirees.rembourserBillet(c, e, b, lire(z.object({ raison: z.string() }), corps).raison); }

  // Événements
  @Get("evenements-reglages") reglagesEvenements(@Ctx() c: Contexte, @Param("e") e: string) { return this.f.evenementsPrives.reglages(c, e); }
  @Put("evenements-reglages") @HttpCode(204) async reglerEvenements(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.f.evenementsPrives.regler(c, e, lire(z.object({ acomptePourcent: z.number().optional(), validiteDevisJours: z.number().optional(), conditions: z.string().optional() }), b)); }
  @Get("evenements") evenements(@Ctx() c: Contexte, @Param("e") e: string, @Query() q: unknown) { return this.f.evenementsPrives.liste(c, e, lire(z.object({ etat: z.enum(["demande", "devis-envoye", "accepte", "confirme", "passe", "annule"]).optional() }), q)); }
  @Post("evenements") async creerEvenement(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.f.evenementsPrives.creer(c, e, lire(demande, b)) }; }
  @Get("evenements/:id") evenement(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { return this.f.evenementsPrives.detail(c, e, id); }
  @Post("evenements/:id/devis") faireDevis(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { return this.f.evenementsPrives.faireDevis(c, e, id, lire(z.object({ lignes: z.array(ligne) }), b).lignes); }
  @Post("devis/:d/envoyer") @HttpCode(200) envoyerDevis(@Ctx() c: Contexte, @Param("e") e: string, @Param("d") d: string, @Body() b: unknown) { return this.f.evenementsPrives.envoyerDevis(c, e, d, lire(z.object({ email: z.string().nullish() }), b ?? {}).email); }
  @Post("evenements/:id/acompte") @HttpCode(200) acompte(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { return this.f.evenementsPrives.acompteRecu(c, e, id, lire(z.object({ moyen: z.string() }), b).moyen); }
  @Post("evenements/:id/confirmer") @HttpCode(204) async confirmer(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { await this.f.evenementsPrives.confirmer(c, e, id); }
  @Post("evenements/:id/annuler") @HttpCode(204) async annulerEvenement(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { await this.f.evenementsPrives.annuler(c, e, id, lire(z.object({ raison: z.string() }), b).raison); }
  @Post("evenements/:id/taches") async ajouterTache(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string, @Body() b: unknown) { return { id: await this.f.evenementsPrives.ajouterTache(c, e, id, lire(z.object({ libelle: z.string(), echeance: z.string().nullish() }), b)) }; }
  @Post("evenements-taches/:t") @HttpCode(204) async cocher(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) { await this.f.evenementsPrives.cocherTache(c, e, t, lire(z.object({ fait: z.boolean() }), b).fait); }
}

/** Côté clients du restaurant : pas de compte, pas de session. Chaque adresse porte son propre jeton. */
@Controller()
class FidelisationPublicHttp {
  constructor(@Inject(FIDELISATION) private readonly f: Fidelisation) {}
  // Fidélité : le jeton public de l'établissement, puis un lien reçu par e-mail
  @Post("fidelite-public/:jeton/lien") @HttpCode(200) demanderLien(@Param("jeton") j: string, @Body() b: unknown) { return this.f.fidelite.demanderLien(j, lire(coordonnees, b)); }
  @Get("fidelite-carte/:lien") carteParLien(@Param("lien") l: string) { return this.f.fidelite.carteParLien(l); }
  // Cartes cadeaux
  @Post("cartes-cadeaux-public/:jeton/achat") acheterCarte(@Param("jeton") j: string, @Body() b: unknown) { return this.f.fidelite.acheterEnLigne(j, lire(carte, b)); }
  @Post("cartes-cadeaux-public/:jeton/achat/:id/confirmer") @HttpCode(200) confirmerAchat(@Param("jeton") j: string, @Param("id") id: string) { return this.f.fidelite.confirmerAchat(j, id); }
  @Get("cartes-cadeaux-public/:jeton/:code") soldeCarte(@Param("jeton") j: string, @Param("code") code: string) { return this.f.fidelite.soldeParCode(j, code); }
  // Campagnes : se désinscrire
  @Get("desinscription/:jeton") pageDesinscription(@Param("jeton") j: string) { return this.f.campagnes.pageDesinscription(j); }
  @Post("desinscription/:jeton") @HttpCode(200) desinscrire(@Param("jeton") j: string) { return this.f.campagnes.desinscrire(j); }
  // Soirées à thème : la page à partager, la réservation, le billet
  @Get("soirees-public/:jeton") pageSoiree(@Param("jeton") j: string) { return this.f.soirees.page(j); }
  @Post("soirees-public/:jeton/billets") reserver(@Param("jeton") j: string, @Body() b: unknown) { return this.f.soirees.reserver(j, lire(reservation, b)); }
  @Get("billets-soiree/:lien") billet(@Param("lien") l: string) { return this.f.soirees.billet(l); }
  @Post("billets-soiree/:lien/confirmer") @HttpCode(200) confirmerBillet(@Param("lien") l: string) { return this.f.soirees.confirmer(l); }
  @Post("billets-soiree/:lien/simuler") @HttpCode(204) async simulerBillet(@Param("lien") l: string, @Body() b: unknown) { await this.f.soirees.simuler(l, lire(z.object({ resultat: z.enum(["reussi", "echoue"]) }), b).resultat); }
  @Post("billets-soiree/:lien/annuler") @HttpCode(200) annulerBillet(@Param("lien") l: string) { return this.f.soirees.annulerBillet(l); }
  // Événements : le formulaire de demande (jeton public de l'établissement), puis le devis par son lien
  @Post("evenements-demande/:jeton") @HttpCode(200) demander(@Param("jeton") j: string, @Body() b: unknown) { return this.f.evenementsPrives.demander(j, lire(demande, b)); }
  @Get("devis-public/:lien") devis(@Param("lien") l: string) { return this.f.evenementsPrives.devisParLien(l); }
  @Post("devis-public/:lien/accepter") @HttpCode(200) accepter(@Param("lien") l: string, @Body() b: unknown) { return this.f.evenementsPrives.accepter(l, lire(z.object({ nom: z.string() }), b).nom); }
  @Post("devis-public/:lien/refuser") @HttpCode(200) refuser(@Param("lien") l: string) { return this.f.evenementsPrives.refuser(l); }
}
@Module({})
export class FidelisationModule {
  static avec(f: Fidelisation) { return { module: FidelisationModule, controllers: [FidelisationHttp, FidelisationPublicHttp], providers: [{ provide: FIDELISATION, useValue: f }] }; }
}
