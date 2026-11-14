/**
 * L'Import (A55) : arriver dans Feedy sans tout ressaisir.
 * Pour l'instant : un texte collé ou un tableur (CSV). La lecture d'un PDF ou d'une photo demandera un modèle d'IA et sa clé ; elle se branchera sur analyser().
 * Règle : rien n'est ajouté à la carte avant que le gérant ait vérifié, et les plats importés ne sont pas en vente tant qu'ils n'ont pas été relus.
 */
import { lireMontant } from "@feedy/core";
import { eq } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import { exiger } from "../../socle/auth.js";
import type { Base } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { categories, plats } from "../carte/schema.js";

export interface LigneLue {
  nom: string;
  /** En centimes. Vide quand le prix n'a pas pu être lu. */
  prix: number | null;
  categorie: string | null;
  description: string;
  /** « lu » : sûr. « a-verifier » : le gérant doit regarder, et « raison » dit pourquoi. */
  lecture: "lu" | "a-verifier";
  raison: string | null;
}

const CATEGORIES = /^(nos\s+)?(entr[ée]es?|plats?|desserts?|boissons?|vins?|bi[èe]res?|ap[ée]ritifs?|menus?|formules?|fromages?|salades?|pizzas?|burgers?|p[âa]tes|viandes?|poissons?|softs?|cocktails?|caf[ée]s?)$/i;
const PRIX = /(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|eur|euros?)?\s*$/i;

/** Lit un texte collé (une ligne par plat, le prix à la fin, les catégories sur leur propre ligne) ou un CSV avec en-têtes (nom ; prix ; catégorie ; description). */
export function analyser(texte: string): LigneLue[] {
  const lignes = texte.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lignes.length) return [];
  const sep = [";", "\t", ","].find((s) => lignes[0]!.toLowerCase().split(s).map((c) => c.trim()).includes("nom"));
  const lues: LigneLue[] = [];
  if (sep) {
    const tetes = lignes[0]!.toLowerCase().split(sep).map((c) => c.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    const col = (noms: string[]) => tetes.findIndex((t) => noms.includes(t));
    const [iNom, iPrix, iCat, iDesc] = [col(["nom", "plat"]), col(["prix", "prix sur place", "tarif"]), col(["categorie", "famille"]), col(["description", "detail"])];
    for (const l of lignes.slice(1)) {
      const c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ""));
      lues.push(lire(c[iNom] ?? "", iPrix >= 0 ? c[iPrix] ?? "" : "", iCat >= 0 ? c[iCat] || null : null, iDesc >= 0 ? c[iDesc] ?? "" : ""));
    }
  } else {
    let categorie: string | null = null;
    for (const l of lignes) {
      const m = l.match(PRIX);
      if (!m) {
        // un titre de catégorie : en capitales, terminé par deux-points, ou un mot connu seul (« Entrées », « Nos plats »)
        const mots = l.split(/\s+/);
        const titre = l.length <= 40 && !l.includes(",") && (l === l.toUpperCase() || /:$/.test(l) || (mots.length <= 2 && CATEGORIES.test(l)));
        if (titre) { categorie = l.replace(/^[-–—•*\s]+|[-–—:\s]+$/g, ""); continue; }
        // une ligne sans prix qui suit un plat sans description, avec une virgule ou en minuscules : c'est sa description
        const d = lues.at(-1);
        if (d && !d.description && (l.includes(",") || /^[a-zà-ÿ]/.test(l))) { d.description = l; continue; }
      }
      const avant = m ? l.slice(0, m.index).replace(/[.\s…·_-]+$/, "") : l;
      const [nom, ...reste] = avant.split(/\s[-–—:]\s|,\s(?=[a-zà-ÿ])/);
      lues.push(lire(nom ?? "", m?.[1] ?? "", categorie, reste.join(", ")));
    }
  }
  // un même nom deux fois : à vérifier
  const vus = new Map<string, number>();
  for (const l of lues) vus.set(l.nom.toLowerCase(), (vus.get(l.nom.toLowerCase()) ?? 0) + 1);
  for (const l of lues) if (l.lecture === "lu" && (vus.get(l.nom.toLowerCase()) ?? 0) > 1) { l.lecture = "a-verifier"; l.raison = "Ce plat apparaît deux fois."; }
  return lues.filter((l) => l.nom);
}
function lire(nom: string, prixTexte: string, categorie: string | null, description: string): LigneLue {
  const propre = nom.trim().replace(/\s+/g, " ");
  let prix: number | null = null, raison: string | null = null;
  try { prix = prixTexte ? lireMontant(prixTexte) : null; } catch { raison = "Prix illisible."; }
  if (prix === null && !raison) raison = "Prix manquant.";
  else if (prix !== null && (prix === 0 || prix > 50000)) raison = "Ce prix paraît étrange.";
  else if (propre.length < 3) raison = "Nom très court.";
  else if (/\bmenu\b|\bformule\b/i.test(propre)) raison = "Est-ce un plat ou un menu ?";
  return { nom: propre, prix, categorie: categorie?.trim() || null, description: description.trim(), lecture: raison ? "a-verifier" : "lu", raison };
}

export class Import {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {}

  /** Ajoute à la carte les lignes que le gérant a vérifiées. Les plats arrivent hors vente, et Feedy dit ce qu'il reste à compléter. */
  async importer(ctx: Contexte, e: string, lignes: { nom: string; prix: number; categorie?: string | null; description?: string }[]): Promise<{ plats: number; categories: number; aCompleter: { sansIngredients: number; sansPhoto: number; horsVente: number } }> {
    exiger(ctx, "import.lancer");
    if (!ctx.etablissements.has(e)) throw introuvable("Cet établissement");
    if (!lignes.length) throw invalide("import-vide", "Il n'y a aucun plat à importer.");
    const mauvaise = lignes.find((l) => !l.nom.trim() || !Number.isSafeInteger(l.prix) || l.prix < 0);
    if (mauvaise) throw invalide("ligne-invalide", `Vérifiez « ${mauvaise.nom || "un plat sans nom"} » : il lui faut un nom et un prix.`);
    return this.base.pourCompte(ctx.compteId, async (tx) => {
      await exigerAppActive(tx, e, "import", "L'Import");
      await exigerAppActive(tx, e, "carte", "La Carte");
      const existantes = new Map((await tx.select({ id: categories.id, nom: categories.nom }).from(categories).where(eq(categories.etablissementId, e))).map((c) => [c.nom.toLowerCase(), c.id]));
      let ordreCat = existantes.size, creees = 0;
      for (const nom of new Set(lignes.map((l) => l.categorie?.trim()).filter((x): x is string => !!x))) {
        if (existantes.has(nom.toLowerCase())) continue;
        const [c] = await tx.insert(categories).values({ compteId: ctx.compteId, etablissementId: e, nom, ordre: ++ordreCat }).returning({ id: categories.id });
        existantes.set(nom.toLowerCase(), c!.id); creees++;
      }
      await tx.insert(plats).values(lignes.map((l, i) => ({ compteId: ctx.compteId, etablissementId: e, nom: l.nom.trim(), description: l.description?.trim() ?? "", prixSurPlace: l.prix,
        categorieId: l.categorie ? existantes.get(l.categorie.trim().toLowerCase()) ?? null : null, enVente: false, ordre: 1000 + i })));
      await noter(tx, ctx, "import.carte", { etablissementId: e, donnees: { plats: lignes.length, categories: creees } });
      await this.evenements.publier(tx, ctx.compteId, "import", "import.carte.importee", { etablissementId: e, donnees: { plats: lignes.length } });
      return { plats: lignes.length, categories: creees, aCompleter: { sansIngredients: lignes.length, sansPhoto: lignes.length, horsVente: lignes.length } };
    });
  }
}
