/** La façade HTTP du socle. Elle ne contient aucune règle : elle lit la requête, appelle un service, renvoie la réponse. */
import {
  type ArgumentsHost, Body, type CanActivate, Catch, Controller, createParamDecorator, Delete, type ExceptionFilter, type ExecutionContext, Get, Headers, HttpCode,
  HttpException, Inject, Injectable, Module, Param, Patch, Post, Put, Req, Res, UseGuards,
} from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { z } from "zod";
import type { Contexte } from "../socle/contexte.js";
import { codePg, invalide, nonConnecte, Refus } from "../socle/erreurs.js";
import type { Socle } from "../socle/index.js";

export const SOCLE = Symbol("SOCLE");

/** Vérifie la forme de ce que le client envoie, et dit ce qui ne va pas. */
export function lire<T>(schema: z.ZodType<T>, corps: unknown): T {
  const r = schema.safeParse(corps);
  if (!r.success) throw invalide("requete-invalide", "La demande est incomplète ou mal formée.", { champs: r.error.issues.map((i) => i.path.join(".")) });
  return r.data;
}
const jetonDe = (autorisation?: string): string => {
  const [type, jeton] = (autorisation ?? "").split(" ");
  if (type !== "Bearer" || !jeton) throw nonConnecte();
  return jeton;
};

/** Toute erreur devient une réponse claire. Une erreur imprévue ne laisse rien fuir de l'intérieur. */
@Catch()
class FiltreErreurs implements ExceptionFilter {
  catch(e: unknown, hote: ArgumentsHost) {
    const rep = hote.switchToHttp().getResponse();
    if (e instanceof Refus) return rep.status(e.statut).json({ code: e.code, message: e.message, ...(e.detail && { detail: e.detail }) });
    if (e instanceof HttpException) return rep.status(e.getStatus()).json({ code: "requete-refusee", message: e.message });
    // un identifiant mal formé dans l'adresse (pas un uuid) : la base le refuse, et pour l'utilisateur c'est une page qui n'existe pas
    if (codePg(e) === "22P02") return rep.status(404).json({ code: "introuvable", message: "Cette page n'existe pas ou n'existe plus. Revenez à la liste et rouvrez-la." });
    console.error(e);
    return rep.status(500).json({ code: "erreur", message: "Une erreur est survenue de notre côté. Rien n'a été enregistré. Réessayez dans un instant." });
  }
}

/** Exige une session et un compte (en-tête X-Feedy-Compte), et pose le contexte sur la requête. */
@Injectable()
export class GardeCompte implements CanActivate {
  constructor(@Inject(SOCLE) private readonly s: Socle) {}
  async canActivate(c: ExecutionContext): Promise<boolean> {
    const req = c.switchToHttp().getRequest();
    const { utilisateurId } = await this.s.auth.parJeton(jetonDe(req.headers.authorization));
    const compteId = req.headers["x-feedy-compte"];
    if (typeof compteId !== "string" || !z.uuid().safeParse(compteId).success) throw invalide("compte-manquant", "Indiquez le compte dans l'en-tête X-Feedy-Compte.");
    req.contexte = await this.s.auth.contexte(utilisateurId, compteId);
    return true;
  }
}
export const Ctx = createParamDecorator((_d: unknown, c: ExecutionContext): Contexte => c.switchToHttp().getRequest().contexte);

@Controller()
class Entree {
  constructor(@Inject(SOCLE) private readonly s: Socle) {}

  @Post("inscription")
  inscription(@Body() corps: unknown) {
    return this.s.comptes.inscrire(lire(z.object({
      compte: z.string(), etablissement: z.object({ nom: z.string(), pays: z.string().length(2) }),
      gerant: z.object({ nom: z.string(), email: z.string(), motDePasse: z.string() }),
    }), corps));
  }

  @Post("connexion") @HttpCode(200)
  async connexion(@Body() corps: unknown) {
    const c = lire(z.object({ email: z.string(), motDePasse: z.string(), code: z.string().optional() }), corps);
    const session = await this.s.auth.connecter(c.email, c.motDePasse, c.code);
    return { jeton: session.jeton, nom: session.nom, comptes: await this.s.auth.comptesDe(session.utilisateurId) };
  }

  /** Répond toujours la même chose : on ne dit pas si l'adresse a un compte. */
  @Post("mot-de-passe/oublie") @HttpCode(204)
  async oublie(@Body() corps: unknown) { await this.s.auth.demanderMotDePasse(lire(z.object({ email: z.string() }), corps).email); }

  @Post("mot-de-passe/choisir") @HttpCode(200)
  choisir(@Body() corps: unknown) { const c = lire(z.object({ jeton: z.string(), motDePasse: z.string() }), corps); return this.s.auth.choisirMotDePasse(c.jeton, c.motDePasse); }

  /** Une photo de plat : publique, gardée longtemps en mémoire par le navigateur (son adresse ne change jamais). */
  @Get("fichiers/:id")
  async fichier(@Param("id") id: string, @Res() rep: { setHeader(n: string, v: string): void; end(d: Buffer): void }) {
    const f = await this.s.fichiers.lire(id);
    rep.setHeader("Content-Type", f.type);
    rep.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    rep.setHeader("X-Content-Type-Options", "nosniff");
    rep.end(f.donnees);
  }

  @Post("deconnexion") @HttpCode(204)
  async deconnexion(@Headers("authorization") a?: string) { await this.s.auth.deconnecter(jetonDe(a)); }

  @Get("moi")
  async moi(@Headers("authorization") a?: string) {
    const u = await this.s.auth.parJeton(jetonDe(a));
    return { nom: u.nom, email: u.email, doubleVerification: u.doubleVerification, comptes: await this.s.auth.comptesDe(u.utilisateurId) };
  }

  // ---------- Double vérification : une appli d'authentification donne un code à six chiffres à chaque connexion
  @Post("double-verification/preparer") @HttpCode(200)
  async preparer(@Headers("authorization") a?: string) { return this.s.auth.preparerDoubleVerification((await this.s.auth.parJeton(jetonDe(a))).utilisateurId); }

  @Post("double-verification/activer") @HttpCode(204)
  async activer2(@Body() corps: unknown, @Headers("authorization") a?: string) { await this.s.auth.activerDoubleVerification((await this.s.auth.parJeton(jetonDe(a))).utilisateurId, lire(z.object({ code: z.string() }), corps).code); }

  @Post("double-verification/couper") @HttpCode(204)
  async couper2(@Body() corps: unknown, @Headers("authorization") a?: string) { await this.s.auth.couperDoubleVerification((await this.s.auth.parJeton(jetonDe(a))).utilisateurId, lire(z.object({ motDePasse: z.string() }), corps).motDePasse); }
}

@Controller() @UseGuards(GardeCompte)
class Compte {
  constructor(@Inject(SOCLE) private readonly s: Socle) {}

  @Get("contexte")
  contexte(@Ctx() ctx: Contexte) { return { membreId: ctx.membreId, role: ctx.roleCle, droits: [...ctx.droits].sort(), etablissements: [...ctx.etablissements] }; }

  @Get("etablissements")
  etablissements(@Ctx() ctx: Contexte) { return this.s.comptes.etablissements(ctx); }

  @Post("etablissements")
  async creer(@Ctx() ctx: Contexte, @Body() corps: unknown) { return { id: await this.s.comptes.creerEtablissement(ctx, lire(z.object({ nom: z.string(), pays: z.string().length(2) }), corps)) }; }

  @Patch("etablissements/:id")
  regler(@Ctx() ctx: Contexte, @Param("id") id: string, @Body() corps: unknown) {
    return this.s.comptes.regler(ctx, id, lire(z.object({ nom: z.string().optional(), teinteClients: z.string().optional(), teinteEquipe: z.string().optional(), logo: z.string().max(200).nullish(), reglages: z.record(z.string(), z.unknown()).optional(), adresse: z.string().optional(), codePostal: z.string().optional(), ville: z.string().optional(), telephone: z.string().optional(), email: z.string().optional(), numeroEntreprise: z.string().optional() }), corps));
  }

  @Get("etablissements/:id/apps")
  apps(@Ctx() ctx: Contexte, @Param("id") id: string) { return this.s.apps.liste(ctx, id); }

  @Post("etablissements/:id/apps/:cle") @HttpCode(200)
  async activer(@Ctx() ctx: Contexte, @Param("id") id: string, @Param("cle") cle: string, @Body() corps: unknown) {
    return { activees: await this.s.apps.activer(ctx, id, cle, lire(z.object({ avecCeQuIlFaut: z.boolean().optional() }), corps ?? {})) };
  }

  @Delete("etablissements/:id/apps/:cle") @HttpCode(204)
  async couper(@Ctx() ctx: Contexte, @Param("id") id: string, @Param("cle") cle: string) { await this.s.apps.couper(ctx, id, cle); }

  /** Dépose une photo : le corps de la requête est le fichier lui-même (Content-Type image/jpeg, image/png ou image/webp). */
  @Post("etablissements/:id/fichiers")
  async deposer(@Ctx() ctx: Contexte, @Param("id") id: string, @Req() req: AsyncIterable<Buffer> & { headers: Record<string, string | undefined> }) {
    const morceaux: Buffer[] = [];
    let taille = 0;
    for await (const m of req) { taille += m.length; if (taille > 6 * 1024 * 1024) throw invalide("fichier-trop-lourd", "Cette photo dépasse 5 Mo. Choisissez-en une plus légère."); morceaux.push(m); }
    return this.s.fichiers.deposer(ctx, id, Buffer.concat(morceaux));
  }

  @Get("droits")
  droits() { return this.s.registre.toutes().filter((m) => m.droits.length).map((m) => ({ app: m.nom, droits: m.droits })); }

  @Get("roles")
  roles(@Ctx() ctx: Contexte) { return this.s.droits.roles(ctx); }

  @Post("roles")
  async creerRole(@Ctx() ctx: Contexte, @Body() corps: unknown) { return { id: await this.s.droits.creerRole(ctx, lire(z.object({ nom: z.string() }), corps).nom) }; }

  @Put("roles/:id/droits") @HttpCode(204)
  async reglerRole(@Ctx() ctx: Contexte, @Param("id") id: string, @Body() corps: unknown) { await this.s.droits.reglerRole(ctx, id, lire(z.object({ droits: z.array(z.string()) }), corps).droits); }

  @Get("membres")
  membres(@Ctx() ctx: Contexte) { return this.s.droits.membres(ctx); }

  @Put("membres/:id/role") @HttpCode(204)
  async changerRole(@Ctx() ctx: Contexte, @Param("id") id: string, @Body() corps: unknown) { await this.s.droits.changerRole(ctx, id, lire(z.object({ roleId: z.uuid() }), corps).roleId); }

  @Post("membres")
  async ajouterMembre(@Ctx() ctx: Contexte, @Body() corps: unknown) {
    return { id: await this.s.droits.ajouterMembre(ctx, lire(z.object({ nom: z.string(), email: z.string(), roleId: z.uuid(), etablissements: z.array(z.uuid()) }), corps)) };
  }

  @Delete("membres/:id") @HttpCode(204)
  async retirerMembre(@Ctx() ctx: Contexte, @Param("id") id: string) { await this.s.droits.retirerMembre(ctx, id); }

  @Put("code-personnel") @HttpCode(204)
  async code(@Ctx() ctx: Contexte, @Body() corps: unknown) { await this.s.auth.definirCode(ctx, lire(z.object({ code: z.string() }), corps).code); }
}

@Module({})
export class SocleModule {
  static avec(socle: Socle) {
    return { module: SocleModule, global: true, controllers: [Entree, Compte], providers: [{ provide: SOCLE, useValue: socle }, GardeCompte, { provide: APP_FILTER, useClass: FiltreErreurs }], exports: [SOCLE, GardeCompte] };
  }
}
