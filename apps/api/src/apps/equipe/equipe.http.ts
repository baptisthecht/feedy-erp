/** La façade HTTP de la famille Équipe : Équipe, Planning, Pointage, Tâches et consignes, Annonces. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Annonces } from "./annonces.js";
import type { Equipe } from "./equipe.js";
import type { Planning } from "./planning.js";
import type { Pointages } from "./pointage.js";
import type { Taches } from "./taches.js";

export interface ServicesEquipe { equipe: Equipe; planning: Planning; pointage: Pointages; taches: Taches; annonces: Annonces }
export const EQUIPE_SERVICES = Symbol("EQUIPE");

const jour = z.string().regex(/^\d{4}-\d{2}-\d{2}$/), heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), entier = z.number().int().min(0);
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const decision = z.object({ accepte: z.boolean(), reponse: z.string().optional() });
const fiche = z.object({
  nom: z.string(), telephone: z.string().nullish(), email: z.string().nullish(), adresse: z.string().nullish(), poste: z.string().nullish(), secteur: z.enum(["salle", "cuisine"]).nullish(), competences: z.array(z.string()).optional(),
  contrat: z.string().nullish(), tauxHoraire: entier.nullish(), minutesSemaine: entier.nullish(), debut: jour.nullish(), fin: jour.nullish(), finEssai: jour.nullish(), auxPourboires: z.boolean().optional(),
});
const creneau = z.object({ ficheId: z.uuid().nullish(), poste: z.string(), debut: instant, fin: instant, pauseMinutes: entier.optional(), note: z.string().nullish() });
const action = z.enum(["arrivee", "depart", "pause", "reprise"]);
const tache = z.object({ titre: z.string(), detail: z.string().optional(), listeId: z.uuid().nullish(), ficheId: z.uuid().nullish(), poste: z.string().nullish(), recurrence: z.enum(["une-fois", "jour", "semaine", "mois"]).optional(),
  jourSemaine: z.number().int().nullish(), jourMois: z.number().int().nullish(), date: jour.nullish(), heureLimite: heure.nullish() });
const annonce = z.object({ titre: z.string(), texte: z.string().optional(), cible: z.enum(["tous", "salle", "cuisine"]).optional(), importante: z.boolean().optional(), sorte: z.enum(["consigne", "plat-du-jour"]).optional(), debut: instant.nullish(), fin: instant.nullish() });

@Controller("etablissements/:e/equipe") @UseGuards(GardeCompte)
class EquipeHttp {
  constructor(@Inject(EQUIPE_SERVICES) private readonly s: ServicesEquipe) {}
  @Get() liste(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.equipe.liste(c, e); }
  @Get("moi") moi(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.equipe.maFiche(c, e); }
  @Get("alertes") alertes(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.equipe.alertes(c, e); }
  @Put("alertes") @HttpCode(204) async reglerAlertes(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.s.equipe.reglerAlertes(c, e, lire(z.object({ jours: z.number().int() }), b).jours); }
  @Post("fiches") async creer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.s.equipe.creerFiche(c, e, lire(fiche.extend({ membreId: z.uuid().nullish(), acces: z.object({ email: z.string(), roleId: z.uuid() }).nullish() }), b)) };
  }
  @Get("fiches/:f") fiche(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string) { return this.s.equipe.fiche(c, e, f); }
  @Patch("fiches/:f") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { await this.s.equipe.modifierFiche(c, e, f, lire(fiche.partial(), b)); }
  @Put("fiches/:f/documents/:cle") @HttpCode(204) async document(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Param("cle") cle: string, @Body() b: unknown) {
    await this.s.equipe.marquerDocument(c, e, f, cle, lire(z.object({ recu: z.boolean() }), b).recu);
  }
  @Post("fiches/:f/depart") @HttpCode(200) depart(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { return this.s.equipe.depart(c, e, f, lire(z.object({ date: jour.optional(), motif: z.string().optional() }), b ?? {})); }
  @Post("departs/appliquer") @HttpCode(200) async appliquer(@Ctx() c: Contexte, @Param("e") e: string) { return { coupes: await this.s.equipe.appliquerDeparts(c, e) }; }
  @Get("conges") conges(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.equipe.conges(c, e); }
  @Post("conges") async demander(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.s.equipe.demanderConge(c, e, lire(z.object({ sorte: z.enum(["conge", "maladie", "absence", "recuperation"]).optional(), du: jour, au: jour, motif: z.string().optional(), ficheId: z.uuid().optional() }), b)) };
  }
  @Put("conges/:g/decision") @HttpCode(204) async decider(@Ctx() c: Contexte, @Param("e") e: string, @Param("g") g: string, @Body() b: unknown) { await this.s.equipe.deciderConge(c, e, g, lire(decision, b)); }
  @Delete("conges/:g") @HttpCode(204) async annuler(@Ctx() c: Contexte, @Param("e") e: string, @Param("g") g: string) { await this.s.equipe.annulerConge(c, e, g); }
  @Get("pourboires") pourboires(@Ctx() c: Contexte, @Param("e") e: string, @Query("du") du: string, @Query("au") au: string) { return this.s.equipe.pourboires(c, e, { du, au }); }
  @Put("pourboires/regle") @HttpCode(204) async regle(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    await this.s.equipe.reglerPourboires(c, e, lire(z.object({ regle: z.enum(["egal", "heures", "poste"]), poids: z.record(z.string(), z.number()).optional() }), b));
  }
}

@Controller("etablissements/:e/planning") @UseGuards(GardeCompte)
class PlanningHttp {
  constructor(@Inject(EQUIPE_SERVICES) private readonly s: ServicesEquipe) {}
  @Get("reglages") reglages(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.planning.reglages(c, e); }
  @Put("reglages") @HttpCode(204) async regler(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.s.planning.regler(c, e, lire(z.object({ postes: z.array(z.string()).optional(), partVisee: z.number().nullish() }), b)); }
  @Get("semaines/:lundi") semaine(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string) { return this.s.planning.semaine(c, e, l); }
  @Get("semaines/:lundi/publie") publie(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string) { return this.s.planning.semainePubliee(c, e, l); }
  @Get("semaines/:lundi/moi") moi(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string) { return this.s.planning.monPlanning(c, e, l); }
  @Get("semaines/:lundi/cout") cout(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string, @Query("chiffrePrevu") ca?: string) { return this.s.planning.cout(c, e, l, { chiffrePrevu: ca && /^\d+$/.test(ca) ? Number(ca) : null }); }
  @Post("semaines/:lundi/publier") @HttpCode(200) publier(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string) { return this.s.planning.publier(c, e, l); }
  @Post("semaines/:lundi/modele") @HttpCode(200) appliquer(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string, @Body() b: unknown) { return this.s.planning.appliquerModele(c, e, lire(z.object({ modeleId: z.uuid() }), b).modeleId, l); }
  @Post("creneaux") async creer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.s.planning.creerCreneau(c, e, lire(creneau, b)) }; }
  @Patch("creneaux/:k") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { await this.s.planning.modifierCreneau(c, e, k, lire(creneau.partial(), b)); }
  @Delete("creneaux/:k") @HttpCode(204) async supprimer(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { await this.s.planning.supprimerCreneau(c, e, k); }
  @Get("modeles") modeles(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.planning.modeles(c, e); }
  @Post("modeles") async enregistrer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.s.planning.enregistrerModele(c, e, lire(z.object({ nom: z.string(), lundi: jour }), b)) }; }
  @Delete("modeles/:m") @HttpCode(204) async supprimerModele(@Ctx() c: Contexte, @Param("e") e: string, @Param("m") m: string) { await this.s.planning.supprimerModele(c, e, m); }
  @Get("disponibilites") disponibilites(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.planning.disponibilites(c, e); }
  @Post("disponibilites") async declarer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.s.planning.declarerDisponibilite(c, e, lire(z.object({ sorte: z.enum(["indisponible", "souhait"]), jour: z.number().int().nullish(), date: jour.nullish(), de: heure.nullish(), a: heure.nullish(), note: z.string().nullish(), ficheId: z.uuid().optional() }), b)) };
  }
  @Delete("disponibilites/:d") @HttpCode(204) async retirer(@Ctx() c: Contexte, @Param("e") e: string, @Param("d") d: string) { await this.s.planning.retirerDisponibilite(c, e, d); }
  @Get("echanges") echanges(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.planning.echanges(c, e); }
  @Post("echanges") async proposer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.s.planning.proposerEchange(c, e, lire(z.object({ creneauId: z.uuid(), versFicheId: z.uuid(), creneauRetourId: z.uuid().nullish(), message: z.string().optional() }), b)) };
  }
  @Put("echanges/:x/reponse") @HttpCode(204) async repondre(@Ctx() c: Contexte, @Param("e") e: string, @Param("x") x: string, @Body() b: unknown) { await this.s.planning.repondreEchange(c, e, x, lire(z.object({ accepte: z.boolean() }), b).accepte); }
  @Put("echanges/:x/validation") @HttpCode(204) async valider(@Ctx() c: Contexte, @Param("e") e: string, @Param("x") x: string, @Body() b: unknown) { await this.s.planning.validerEchange(c, e, x, lire(decision, b)); }
}

@Controller("etablissements/:e/pointage") @UseGuards(GardeCompte)
class PointageHttp {
  constructor(@Inject(EQUIPE_SERVICES) private readonly s: ServicesEquipe) {}
  @Get("reglages") reglages(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.pointage.reglages(c, e); }
  @Put("reglages") @HttpCode(204) async regler(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    await this.s.pointage.regler(c, e, lire(z.object({ toleranceRetard: z.number().int().optional(), arrondi: z.number().int().optional(), telephone: z.boolean().optional(), lieu: z.object({ lat: z.number(), lon: z.number(), rayon: z.number() }).nullish() }), b));
  }
  @Get("presents") presents(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.pointage.presents(c, e); }
  @Post("moi") @HttpCode(200) pointer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    const x = lire(z.object({ action, position: z.object({ lat: z.number(), lon: z.number() }).optional() }), b);
    return this.s.pointage.pointer(c, e, x.action, { position: x.position });
  }
  @Post("code") @HttpCode(200) avecCode(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { const x = lire(z.object({ code: z.string(), action }), b); return this.s.pointage.pointerAvecCode(c, e, x.code, x.action); }
  @Post("fiches/:f") @HttpCode(200) pour(@Ctx() c: Contexte, @Param("e") e: string, @Param("f") f: string, @Body() b: unknown) { return this.s.pointage.pointerPour(c, e, f, lire(z.object({ action }), b).action); }
  @Get("semaines/:lundi") feuilles(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string, @Query("ficheId") ficheId?: string) { return this.s.pointage.feuilles(c, e, l, { ficheId }); }
  @Get("semaines/:lundi/ecarts") ecarts(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string) { return this.s.pointage.ecarts(c, e, l); }
  @Post("semaines/:lundi/validation") @HttpCode(200) valider(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string, @Body() b: unknown) { return this.s.pointage.validerSemaine(c, e, l, lire(z.object({ ficheId: z.uuid().optional() }), b ?? {})); }
  @Delete("semaines/:lundi/validation") @HttpCode(204) async rouvrir(@Ctx() c: Contexte, @Param("e") e: string, @Param("lundi") l: string, @Body() b: unknown) { await this.s.pointage.annulerValidation(c, e, l, lire(z.object({ motif: z.string() }), b).motif); }
  @Get("mois/:mois") mois(@Ctx() c: Contexte, @Param("e") e: string, @Param("mois") m: string) { return this.s.pointage.heuresValidees(c, e, m); }
  @Post("pointages") async ajouter(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    const x = lire(z.object({ ficheId: z.uuid(), arrivee: instant, depart: instant.nullish(), pauseMinutes: entier.nullish(), motif: z.string() }), b);
    return { id: await this.s.pointage.modifier(c, e, x, x.motif) };
  }
  @Patch("pointages/:p") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string, @Body() b: unknown) {
    const x = lire(z.object({ arrivee: instant.optional(), depart: instant.nullish(), pauseMinutes: entier.nullish(), motif: z.string() }), b);
    await this.s.pointage.modifier(c, e, { pointageId: p, ...x }, x.motif);
  }
  @Get("pointages/:p/historique") historique(@Ctx() c: Contexte, @Param("e") e: string, @Param("p") p: string) { return this.s.pointage.historique(c, e, p); }
  @Get("corrections") corrections(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.pointage.corrections(c, e); }
  @Post("corrections") async demander(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.s.pointage.demanderCorrection(c, e, lire(z.object({ pointageId: z.uuid().nullish(), arrivee: instant, depart: instant, pauseMinutes: entier.nullish(), motif: z.string() }), b)) };
  }
  @Put("corrections/:k/decision") @HttpCode(204) async decider(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { await this.s.pointage.deciderCorrection(c, e, k, lire(decision, b)); }
}

@Controller("etablissements/:e/taches") @UseGuards(GardeCompte)
class TachesHttp {
  constructor(@Inject(EQUIPE_SERVICES) private readonly s: ServicesEquipe) {}
  @Get() duJour(@Ctx() c: Contexte, @Param("e") e: string, @Query("jour") j?: string) { return this.s.taches.duJour(c, e, { jour: j }); }
  @Get("modeles") modeles() { return this.s.taches.modeles(); }
  @Get("retards") retards(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.taches.retards(c, e); }
  @Get("historique") historique(@Ctx() c: Contexte, @Param("e") e: string, @Query("du") du: string, @Query("au") au: string) { return this.s.taches.historique(c, e, { du, au }); }
  @Post("listes") async creerListe(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return { id: await this.s.taches.creerListe(c, e, lire(z.object({ nom: z.string().optional(), sorte: z.enum(["ouverture", "fermeture", "nettoyage", "autre"]).optional(), heureLimite: heure.nullish(), taches: z.array(z.string()).optional(), modele: z.string().optional() }), b)) };
  }
  @Patch("listes/:l") @HttpCode(204) async modifierListe(@Ctx() c: Contexte, @Param("e") e: string, @Param("l") l: string, @Body() b: unknown) { await this.s.taches.modifierListe(c, e, l, lire(z.object({ nom: z.string().optional(), heureLimite: heure.nullish() }), b)); }
  @Delete("listes/:l") @HttpCode(204) async supprimerListe(@Ctx() c: Contexte, @Param("e") e: string, @Param("l") l: string) { await this.s.taches.supprimerListe(c, e, l); }
  @Post("taches") async creer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.s.taches.creerTache(c, e, lire(tache, b)) }; }
  @Patch("taches/:t") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) { await this.s.taches.modifierTache(c, e, t, lire(tache.partial(), b)); }
  @Delete("taches/:t") @HttpCode(204) async supprimer(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string) { await this.s.taches.supprimerTache(c, e, t); }
  @Put("taches/:t/faite") @HttpCode(200) cocher(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) { return this.s.taches.cocher(c, e, t, lire(z.object({ jour: jour.optional(), commentaire: z.string().optional() }), b ?? {})); }
  @Delete("taches/:t/faite") @HttpCode(204) async decocher(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string, @Query("jour") j?: string) { await this.s.taches.decocher(c, e, t, { jour: j }); }
  @Get("transmissions") transmissions(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.taches.transmissions(c, e); }
  @Post("transmissions") async transmettre(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.s.taches.transmettre(c, e, lire(z.object({ texte: z.string(), service: z.enum(["midi", "soir"]).nullish() }), b)) }; }
  @Post("transmissions/lues") @HttpCode(200) lire(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.s.taches.lireTransmissions(c, e, lire(z.object({ id: z.uuid().optional() }), b ?? {})); }
}

@Controller("etablissements/:e/annonces") @UseGuards(GardeCompte)
class AnnoncesHttp {
  constructor(@Inject(EQUIPE_SERVICES) private readonly s: ServicesEquipe) {}
  @Get() priseDePoste(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.annonces.priseDePoste(c, e); }
  @Get("toutes") toutes(@Ctx() c: Contexte, @Param("e") e: string) { return this.s.annonces.toutes(c, e); }
  @Post() async publier(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return { id: await this.s.annonces.publier(c, e, lire(annonce, b)) }; }
  @Put("reglages") @HttpCode(204) async regler(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.s.annonces.regler(c, e, lire(z.object({ obligatoires: z.boolean() }), b)); }
  @Patch(":a") @HttpCode(204) async modifier(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string, @Body() b: unknown) { await this.s.annonces.modifier(c, e, a, lire(annonce.partial(), b)); }
  @Delete(":a") @HttpCode(204) async retirer(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { await this.s.annonces.retirer(c, e, a); }
  @Put(":a/lue") @HttpCode(204) async lire(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { await this.s.annonces.lire(c, e, a); }
  @Get(":a/lecteurs") lecteurs(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string) { return this.s.annonces.lecteurs(c, e, a); }
}

@Module({})
export class EquipeModule {
  static avec(s: ServicesEquipe) { return { module: EquipeModule, controllers: [EquipeHttp, PlanningHttp, PointageHttp, TachesHttp, AnnoncesHttp], providers: [{ provide: EQUIPE_SERVICES, useValue: s }] }; }
}
