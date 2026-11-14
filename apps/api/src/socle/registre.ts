/** Le registre des apps : ce qui existe, ce dont chaque app a besoin, ses droits et ses événements (exigences G-04 à G-06). */
import type { Droit, Manifeste } from "@feedy/core";

export class Registre {
  private readonly parCle = new Map<string, Manifeste>();

  constructor(manifestes: Manifeste[]) {
    for (const m of manifestes) {
      if (this.parCle.has(m.cle)) throw new Error(`Deux apps portent la clé « ${m.cle} ».`);
      this.parCle.set(m.cle, m);
    }
    this.verifier();
  }

  /** Refuse de démarrer si les manifestes se contredisent : mieux vaut le savoir au lancement qu'en plein service. */
  private verifier(): void {
    const publies = new Set(this.toutes().flatMap((m) => m.publie));
    for (const m of this.toutes()) {
      for (const d of m.besoinDe) if (!this.parCle.has(d)) throw new Error(`« ${m.cle} » a besoin de « ${d} », qui n'existe pas.`);
      for (const d of m.droits) if (!d.cle.startsWith(`${m.cle}.`)) throw new Error(`Le droit « ${d.cle} » doit commencer par « ${m.cle}. ».`);
      for (const t of m.publie) if (!t.startsWith(`${m.cle}.`)) throw new Error(`L'événement « ${t} » doit commencer par « ${m.cle}. ».`);
      for (const t of m.ecoute) if (!publies.has(t)) throw new Error(`« ${m.cle} » écoute « ${t} », que personne ne publie.`);
      if (m.toujoursActive && m.besoinDe.some((d) => !this.app(d).toujoursActive)) throw new Error(`« ${m.cle} » est toujours active mais dépend d'une app qu'on peut couper.`);
    }
    for (const m of this.toutes()) this.besoinsComplets(m.cle); // détecte une boucle
  }

  toutes(): Manifeste[] { return [...this.parCle.values()]; }
  existe(cle: string): boolean { return this.parCle.has(cle); }
  app(cle: string): Manifeste {
    const m = this.parCle.get(cle);
    if (!m) throw new Error(`L'app « ${cle} » n'existe pas.`);
    return m;
  }
  /** Toutes les apps dont une app a besoin, de proche en proche, dans l'ordre où il faut les activer. */
  besoinsComplets(cle: string, enCours: string[] = []): string[] {
    if (enCours.includes(cle)) throw new Error(`Les apps se demandent en boucle : ${[...enCours, cle].join(" > ")}.`);
    const ordre: string[] = [];
    for (const d of this.app(cle).besoinDe) for (const x of [...this.besoinsComplets(d, [...enCours, cle]), d]) if (!ordre.includes(x)) ordre.push(x);
    return ordre;
  }
  /** Les apps qui ont directement besoin de celle-ci. */
  utiliseePar(cle: string): string[] { return this.toutes().filter((m) => m.besoinDe.includes(cle)).map((m) => m.cle); }
  droits(): Droit[] { return this.toutes().flatMap((m) => m.droits); }
  droitExiste(cle: string): boolean { return this.droits().some((d) => d.cle === cle); }
  appDuDroit(cle: string): string { return this.toutes().find((m) => m.droits.some((d) => d.cle === cle))!.cle; }
  publie(app: string, type: string): boolean { return this.app(app).publie.includes(type); }
  ecoute(app: string, type: string): boolean { return this.app(app).ecoute.includes(type); }
}
