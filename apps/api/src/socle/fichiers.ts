/** Les fichiers déposés (socle S-07). Pour l'instant : les photos des plats, rangées sur le disque ; un stockage distant se branchera ici. */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { sql } from "drizzle-orm";
import { exiger } from "./auth.js";
import type { Base } from "./base/base.js";
import type { Contexte } from "./contexte.js";
import { introuvable, invalide } from "./erreurs.js";

const TAILLE_MAX = 5 * 1024 * 1024;
/** On reconnaît une image à ses premiers octets, pas à ce que dit l'expéditeur. */
function sorteImage(d: Buffer): { type: string; ext: string } | null {
  if (d.length > 3 && d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (d.length > 8 && d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: "image/png", ext: "png" };
  if (d.length > 12 && d.subarray(0, 4).toString() === "RIFF" && d.subarray(8, 12).toString() === "WEBP") return { type: "image/webp", ext: "webp" };
  return null;
}

export class Fichiers {
  constructor(private readonly base: Base, private readonly dossier: string) {}

  /** Dépose une photo. Rend son adresse, à mettre dans le champ « photo » d'un plat. */
  async deposer(ctx: Contexte, etablissementId: string, donnees: Buffer): Promise<{ id: string; adresse: string }> {
    exiger(ctx, "carte.modifier");
    if (!ctx.etablissements.has(etablissementId)) throw introuvable("Cet établissement");
    if (!donnees.length) throw invalide("fichier-vide", "Ce fichier est vide. Choisissez une photo.");
    if (donnees.length > TAILLE_MAX) throw invalide("fichier-trop-lourd", "Cette photo dépasse 5 Mo. Choisissez-en une plus légère.");
    const sorte = sorteImage(donnees);
    if (!sorte) throw invalide("fichier-refuse", "Ce fichier n'est pas une photo. Formats acceptés : JPEG, PNG, WebP.");
    const id = randomUUID(), chemin = join(ctx.compteId, `${id}.${sorte.ext}`);
    await mkdir(dirname(join(this.dossier, chemin)), { recursive: true });
    await writeFile(join(this.dossier, chemin), donnees);
    await this.base.pourCompte(ctx.compteId, (tx) => tx.execute(sql`INSERT INTO fichiers (id, compte_id, etablissement_id, type, taille, chemin, par) VALUES (${id}::uuid, ${ctx.compteId}::uuid, ${etablissementId}::uuid, ${sorte.type}, ${donnees.length}, ${chemin}, ${ctx.membreId}::uuid)`));
    return { id, adresse: `/fichiers/${id}` };
  }
  /** Une photo de plat est publique : tout le monde peut la lire par son identifiant. */
  async lire(id: string): Promise<{ type: string; donnees: Buffer }> {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw introuvable("Ce fichier");
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT type, chemin FROM fichier_public(${id}::uuid)`));
    const f = r.rows[0] as { type: string; chemin: string } | undefined;
    if (!f) throw introuvable("Ce fichier");
    return { type: f.type, donnees: await readFile(join(this.dossier, f.chemin)) };
  }
}
