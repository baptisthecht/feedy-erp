/** La façade HTTP des Prévisions, de la Mise en place, de l'Hygiène, de l'Anti-gaspillage et des Dépenses. Aucune règle ici. */
import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, Patch, Post, Put, Query, Res, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { Ctx, GardeCompte, lire } from "../../http/socle.module.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Quotidien } from "./index.js";

export const QUOTIDIEN_SERVICES = Symbol("QUOTIDIEN");
const texte = z.string(), jour = z.string().optional(), periode = z.object({ du: jour, au: jour }), entier = z.coerce.number().int(), centimes = z.number().int();
const saisie = { commentaire: texte.nullish(), actionCorrective: texte.nullish(), photo: texte.nullish() };
const heures = z.array(texte), jours = z.array(z.number().int());
const sorteCharge = z.enum(["fixe", "variable"]), frequence = z.enum(["mensuelle", "trimestrielle", "annuelle"]);
interface Reponse { set(entetes: Record<string, string>): unknown }

@Controller("etablissements/:e") @UseGuards(GardeCompte)
class QuotidienHttp {
  constructor(@Inject(QUOTIDIEN_SERVICES) private readonly q: Quotidien) {}

  // ---------- Prévisions (A41)
  @Get("previsions") previsions(@Ctx() c: Contexte, @Param("e") e: string) { return this.q.previsions.semaine(c, e); }
  @Get("previsions/comparaison") comparaison(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.previsions.comparaison(c, e, lire(periode, x)); }
  @Get("previsions/evenements") evenements(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.previsions.evenementsLocaux(c, e, lire(z.object({ depuis: jour }), x)); }
  @Post("previsions/evenements") ajouterEvenement(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.previsions.ajouterEvenement(c, e, lire(z.object({ jour: texte, nom: texte, effet: centimes }), b)); }
  @Delete("previsions/evenements/:id") @HttpCode(204) async supprimerEvenement(@Ctx() c: Contexte, @Param("e") e: string, @Param("id") id: string) { await this.q.previsions.supprimerEvenement(c, e, id); }

  // ---------- Mise en place (A21)
  @Get("mise-en-place") miseEnPlace(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.miseEnPlace.liste(c, e, lire(z.object({ jour }), x).jour); }
  @Post("mise-en-place/recalculer") @HttpCode(200) recalculer(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.miseEnPlace.recalculer(c, e, lire(z.object({ jour }), b ?? {}).jour); }
  @Post("mise-en-place/lignes/:l/cocher") @HttpCode(200) cocher(@Ctx() c: Contexte, @Param("e") e: string, @Param("l") l: string, @Body() b: unknown) { return this.q.miseEnPlace.cocher(c, e, l, lire(z.object({ fait: z.boolean().optional() }), b ?? {}).fait ?? true); }
  @Put("mise-en-place/lignes/:l/affectation") @HttpCode(204) async affecter(@Ctx() c: Contexte, @Param("e") e: string, @Param("l") l: string, @Body() b: unknown) { await this.q.miseEnPlace.affecter(c, e, l, lire(z.object({ membreId: z.uuid().nullable() }), b).membreId); }
  @Post("mise-en-place/restes") @HttpCode(204) async reste(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.q.miseEnPlace.noterReste(c, e, lire(z.object({ ingredientId: z.uuid(), quantite: centimes, jour }), b)); }
  @Post("mise-en-place/etiquettes") @HttpCode(200) etiquette(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.miseEnPlace.etiqueter(c, e, lire(z.object({ ligneId: z.uuid().optional(), produit: texte.optional(), conservationHeures: centimes.optional() }), b)); }
  @Get("mise-en-place/reglages") reglagesMep(@Ctx() c: Contexte, @Param("e") e: string) { return this.q.miseEnPlace.reglages(c, e); }
  @Put("mise-en-place/reglages") @HttpCode(204) async reglerMep(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.q.miseEnPlace.reglerConservationParDefaut(c, e, lire(z.object({ conservationDefautHeures: centimes }), b).conservationDefautHeures); }
  @Put("mise-en-place/preparations/:i") @HttpCode(204) async preparation(@Ctx() c: Contexte, @Param("e") e: string, @Param("i") i: string, @Body() b: unknown) {
    await this.q.miseEnPlace.reglerPreparation(c, e, i, lire(z.object({ conservationHeures: centimes.nullable().optional(), poste: texte.nullable().optional(), exclu: z.boolean().optional() }), b));
  }

  // ---------- Hygiène (A22)
  @Get("hygiene/seuils") seuils(@Ctx() c: Contexte, @Param("e") e: string) { return this.q.hygiene.seuils(c, e); }
  @Get("hygiene/appareils") appareils(@Ctx() c: Contexte, @Param("e") e: string) { return this.q.hygiene.appareils(c, e); }
  @Post("hygiene/appareils") creerAppareil(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.q.hygiene.creerAppareil(c, e, lire(z.object({ nom: texte, sorte: z.enum(["frigo", "congelateur", "friteuse"]), seuilMin: z.number().nullable().optional(), seuilMax: z.number().optional(), heures: heures.optional(), jours: jours.optional() }), b));
  }
  @Patch("hygiene/appareils/:a") @HttpCode(204) async modifierAppareil(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string, @Body() b: unknown) {
    await this.q.hygiene.modifierAppareil(c, e, a, lire(z.object({ nom: texte.optional(), seuilMin: z.number().nullable().optional(), seuilMax: z.number().optional(), heures: heures.optional(), jours: jours.optional(), actif: z.boolean().optional() }), b));
  }
  @Post("hygiene/appareils/:a/releves") releverAppareil(@Ctx() c: Contexte, @Param("e") e: string, @Param("a") a: string, @Body() b: unknown) { return this.q.hygiene.releverAppareil(c, e, a, lire(z.object({ valeur: z.number(), huileChangee: z.boolean().optional(), ...saisie }), b)); }
  @Get("hygiene/plan") plan(@Ctx() c: Contexte, @Param("e") e: string) { return this.q.hygiene.plan(c, e); }
  @Post("hygiene/plan") creerTache(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.hygiene.creerTache(c, e, lire(z.object({ nom: texte, zone: texte.nullish(), heures: heures.optional(), jours: jours.optional() }), b)); }
  @Patch("hygiene/plan/:t") @HttpCode(204) async modifierTache(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) {
    await this.q.hygiene.modifierTache(c, e, t, lire(z.object({ nom: texte.optional(), zone: texte.nullish(), heures: heures.optional(), jours: jours.optional(), actif: z.boolean().optional() }), b));
  }
  @Post("hygiene/plan/:t/faits") nettoyer(@Ctx() c: Contexte, @Param("e") e: string, @Param("t") t: string, @Body() b: unknown) { return this.q.hygiene.nettoyer(c, e, t, lire(z.object({ conforme: z.boolean().optional(), ...saisie }), b ?? {})); }
  @Post("hygiene/refroidissements") refroidir(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.hygiene.refroidir(c, e, lire(z.object({ produit: texte, tempDebut: z.number(), debutLe: texte, tempFin: z.number(), finLe: texte, ...saisie }), b)); }
  @Post("hygiene/remises-en-temperature") remettre(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.hygiene.remettreEnTemperature(c, e, lire(z.object({ produit: texte, temp: z.number(), debutLe: texte, finLe: texte, ...saisie }), b)); }
  @Post("hygiene/produits-recus") recevoir(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.q.hygiene.recevoir(c, e, lire(z.object({ produit: texte, lot: texte, dlc: texte, fournisseur: texte, quantite: texte.nullish(), ingredientId: z.uuid().nullish(), photo: texte.nullish() }), b));
  }
  @Get("hygiene/produits-recus") produitsRecus(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.hygiene.produitsRecus(c, e, lire(z.object({ lot: texte.optional(), fournisseur: texte.optional(), produit: texte.optional(), limite: entier.optional() }), x)); }
  @Post("hygiene/corrections") corriger(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.hygiene.corriger(c, e, lire(z.object({ cible: z.enum(["releve", "reception"]), id: z.uuid(), texte, valeurCorrigee: z.number().nullish() }), b)); }
  @Get("hygiene/rappels") rappels(@Ctx() c: Contexte, @Param("e") e: string) { return this.q.hygiene.rappels(c, e); }
  @Get("hygiene/historique") historique(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.hygiene.historique(c, e, lire(periode, x)); }
  @Get("hygiene/historique/export") async exporter(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown, @Res({ passthrough: true }) rep: Reponse) {
    const f = await this.q.hygiene.exporter(c, e, lire(periode, x));
    rep.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${f.nom}"` });
    return f.csv;
  }

  // ---------- Anti-gaspillage (A45)
  @Get("anti-gaspillage/raisons") raisons() { return this.q.antiGaspillage.raisons(); }
  @Post("anti-gaspillage/pertes") perte(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.q.antiGaspillage.noterPerte(c, e, lire(z.object({ ingredientId: z.uuid(), quantite: centimes, raison: z.enum(["perime", "trop-prepare", "erreur", "retour-de-salle", "casse"]), commentaire: texte.nullish() }), b));
  }
  @Get("anti-gaspillage/pertes") pertes(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.antiGaspillage.pertes(c, e, lire(periode.extend({ limite: entier.optional() }), x)); }
  @Get("anti-gaspillage/couts") couts(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.antiGaspillage.couts(c, e, lire(periode, x)); }
  @Get("anti-gaspillage/proches-de-la-limite") proches(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.antiGaspillage.procheDeLaLimite(c, e, lire(z.object({ jours: entier.optional() }), x)); }

  // ---------- Dépenses (A39)
  @Get("depenses/categories") categories(@Ctx() c: Contexte, @Param("e") e: string) { return this.q.depenses.categories(c, e); }
  @Post("depenses/categories") creerCategorie(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.depenses.creerCategorie(c, e, lire(z.object({ nom: texte, sorte: sorteCharge }), b)); }
  @Patch("depenses/categories/:k") @HttpCode(204) async modifierCategorie(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) { await this.q.depenses.modifierCategorie(c, e, k, lire(z.object({ nom: texte.optional(), sorte: sorteCharge.optional(), actif: z.boolean().optional() }), b)); }
  @Get("depenses/charges") charges(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.depenses.charges(c, e, lire(z.object({ mois: texte.optional() }), x).mois); }
  @Post("depenses/charges") saisirCharge(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { return this.q.depenses.saisirCharge(c, e, lire(z.object({ categorieId: z.uuid(), libelle: texte, montant: centimes, jour, justificatif: texte.nullish() }), b)); }
  @Delete("depenses/charges/:k") @HttpCode(204) async supprimerCharge(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { await this.q.depenses.supprimerCharge(c, e, k); }
  @Post("depenses/charges/:k/restaurer") @HttpCode(204) async restaurerCharge(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string) { await this.q.depenses.restaurerCharge(c, e, k); }
  @Get("depenses/recurrentes") recurrentes(@Ctx() c: Contexte, @Param("e") e: string) { return this.q.depenses.recurrentes(c, e); }
  @Post("depenses/recurrentes") creerRecurrente(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) {
    return this.q.depenses.creerRecurrente(c, e, lire(z.object({ categorieId: z.uuid(), libelle: texte, montant: centimes, frequence, jourDuMois: centimes.optional(), debut: texte, fin: texte.nullish() }), b));
  }
  @Patch("depenses/recurrentes/:k") @HttpCode(204) async modifierRecurrente(@Ctx() c: Contexte, @Param("e") e: string, @Param("k") k: string, @Body() b: unknown) {
    await this.q.depenses.modifierRecurrente(c, e, k, lire(z.object({ libelle: texte.optional(), montant: centimes.optional(), frequence: frequence.optional(), jourDuMois: centimes.optional(), fin: texte.nullable().optional(), actif: z.boolean().optional() }), b));
  }
  @Put("depenses/personnel/:mois") @HttpCode(204) async personnel(@Ctx() c: Contexte, @Param("e") e: string, @Param("mois") mois: string, @Body() b: unknown) { await this.q.depenses.saisirPersonnel(c, e, mois, lire(z.object({ montant: centimes.nullable() }), b).montant); }
  @Get("depenses/factures") factures(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.depenses.factures(c, e, lire(periode, x)); }
  @Get("depenses/resultat") resultat(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.depenses.resultat(c, e, lire(z.object({ mois: texte.optional() }), x).mois); }
  @Get("depenses/seuil") seuil(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.depenses.seuil(c, e, lire(z.object({ mois: texte.optional() }), x).mois); }
  @Put("depenses/solde") @HttpCode(204) async solde(@Ctx() c: Contexte, @Param("e") e: string, @Body() b: unknown) { await this.q.depenses.reglerSolde(c, e, lire(z.object({ solde: centimes, le: jour }), b)); }
  @Get("depenses/tresorerie") tresorerie(@Ctx() c: Contexte, @Param("e") e: string, @Query() x: unknown) { return this.q.depenses.tresorerie(c, e, lire(z.object({ semaines: entier.optional() }), x)); }
}

@Module({})
export class QuotidienModule {
  static avec(q: Quotidien) { return { module: QuotidienModule, controllers: [QuotidienHttp], providers: [{ provide: QUOTIDIEN_SERVICES, useValue: q }] }; }
}
