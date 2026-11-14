import { CalendarClock, CalendarDays, CalendarX, Info, Mail, MapPin, Phone, ShoppingBag, Sparkles, Utensils, UtensilsCrossed } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Photo } from "../../_metiers/Carte";
import { horsDe, langueDe } from "../../_metiers/Etat";
import { Propulse } from "@/composants/briques";
import { etapesEcrites } from "@/lib/formules";
import { type SitePage } from "@/lib/metiers";
import { lu } from "@/lib/serveur";
import { adressePhoto, adresseDe, heureFr, initiales, jourFr, majuscule, montant, nomLangue, NB } from "@/lib/texte";
import "../../metiers.css";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ langue?: string | string[] }> };
const lire = (slug: string, langue?: string) => lu<SitePage>(`/site/${encodeURIComponent(slug)}${langue ? `?langue=${langue}` : ""}`);

/** L'onglet et les moteurs de recherche lisent le titre et la description que le serveur a écrits. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const p = await lire((await params).slug, langueDe((await searchParams).langue));
  if (p.sorte !== "ok") return { title: "Site du restaurant" };
  const s = p.donnees.seo;
  return { title: s.titre, description: s.description, openGraph: { title: s.titre, description: s.description, type: "website", ...(s.url && { url: s.url }) } };
}

const ICONES = { fermeture: CalendarX, soiree: Sparkles, menu: UtensilsCrossed, info: Info };
const NAV: Record<string, string> = { carte: "La carte", horaires: "Horaires", histoire: "Notre histoire", equipe: "L’équipe", photos: "Photos", contact: "Contact" };
const service = (s: { de: string; a: string }) => `${heureFr(s.de)}${NB}–${NB}${heureFr(s.a)}`;

export default async function Page({ params, searchParams }: Props) {
  const { slug } = await params;
  const langue = langueDe((await searchParams).langue);
  const p = await lire(slug, langue);
  const hors = horsDe(p, {
    inconnu: { titre: "Ce site n’existe pas ou n’est pas encore publié", texte: "Vérifiez l’adresse. Si vous cherchez un restaurant, demandez-lui son adresse exacte." },
    coupe: { titre: "Ce site n’est pas disponible", texte: "Le restaurant n’a pas activé son site pour l’instant. Contactez-le directement." },
    panne: "Le site ne s’affiche pas",
  });
  if (hors) return hors;
  if (p.sorte !== "ok") return null;
  const s = p.donnees, r = s.restaurant, monnaie = r.monnaie;
  const a = (page: string) => s.pages.includes(page);
  const adresse = adresseDe(r);
  const sections = s.carte.categories.map((c) => ({ id: c.id, nom: c.nom, plats: s.carte.plats.filter((x) => x.categorieId === c.id) }));
  const connues = new Set(s.carte.categories.map((c) => c.id));
  const autres = s.carte.plats.filter((x) => !x.categorieId || !connues.has(x.categorieId));
  if (autres.length) sections.push({ id: "autres", nom: s.carte.categories.length ? "Autres" : "La carte", plats: autres });
  const carte = sections.filter((x) => x.plats.length);
  const nav = s.pages.filter((x) => x in NAV);
  const lien = (l: string) => `/site/${encodeURIComponent(slug)}?langue=${l}`;
  const ouvre = s.ouverture;

  return (
    <div className="mt-site" data-tint={r.teinte} data-density="comfort">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(s.seo.jsonLd).replace(/</g, "\\u003c") }} />
      <header className="fd-screen-top mt-site-haut">
        <div className="mt-contenu">
          <div className="pc-line pc-entre">
            <div className="pc-line pc-serre">
              {r.logo ? <img className="fd-avatar pc-enseigne mt-logo" src={adressePhoto(r.logo)} alt="" /> : <span className="fd-avatar pc-enseigne" aria-hidden="true">{initiales(r.nom)}</span>}
              <p className="fd-card-title pc-resto-nom pc-m0">{r.nom}</p>
            </div>
            {s.langues.length > 1 && (
              <nav className="pc-line" aria-label="Langue">
                {s.langues.map((l) => <Link className="fd-pill fd-pill--tint mt-lien-pilule" key={l} href={lien(l)} lang={l} aria-current={l === s.langue ? "true" : undefined}>{nomLangue(l)}</Link>)}
              </nav>
            )}
          </div>
          <div className="mt-hero">
            {r.cuisine && <p className="fd-label pc-m0">{r.cuisine}{r.ville ? ` · ${r.ville}` : ""}</p>}
            <h1 className="fd-hero mt-hero-titre">{r.nom}</h1>
            {s.presentation && <p className="mt-hero-texte">{s.presentation}</p>}
            {ouvre && <p className="fd-label pc-m0"><span className={`fd-tag ${ouvre.ouvert ? "fd-tag--positive" : "fd-tag--alert"}`}>{ouvre.ouvert ? "Ouvert" : "Fermé"}</span> {ouvre.ouvert ? (ouvre.jusqua ? `jusqu’à ${heureFr(ouvre.jusqua)}` : "") : (ouvre.raison ?? "")}</p>}
            {(s.liens.reserver || s.liens.commander) && (
              <div className="mt-actions">
                {s.liens.reserver && <a className="fd-btn fd-btn--inline" href={s.liens.reserver}><CalendarClock className="fd-icon" aria-hidden="true" />Réserver une table</a>}
                {s.liens.commander && <a className="fd-btn fd-btn--inline fd-btn--secondary mt-sur-teinte" href={s.liens.commander}><ShoppingBag className="fd-icon" aria-hidden="true" />Commander en ligne</a>}
              </div>
            )}
          </div>
          {nav.length > 0 && (
            <nav className="pc-defile mt-site-nav" aria-label="Sur cette page">
              {nav.map((x) => <a className="fd-pill fd-pill--tint mt-lien-pilule" key={x} href={`#${x}`}>{NAV[x]}</a>)}
            </nav>
          )}
        </div>
      </header>

      <main className="fd-sheet mt-site-feuille">
        <div className="mt-contenu mt-colonne">
          {s.annonces.map((x) => {
            const Icone = ICONES[x.sorte];
            return <div className={`fd-banner${x.sorte === "fermeture" ? " fd-banner--warning" : ""}`} key={x.id}><Icone className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{x.titre}</b>{x.texte && <span>{x.texte}</span>}</div></div>;
          })}

          {a("carte") && (
            <section id="carte" className="mt-bloc-site" aria-labelledby="t-carte">
              <h2 className="fd-section-title" id="t-carte">La carte</h2>
              {s.carte.formules.length > 0 && (
                <div className="mt-formules">
                  {s.carte.formules.map((f) => (
                    <div className="fd-card" key={f.id}>
                      <div className="pc-entete-plat"><p className="fd-card-title">{f.nom}</p><b className="fd-amount pc-titre-prix">{montant(f.prix.surPlace, monnaie)}</b></div>
                      <p className="pc-desc">{[etapesEcrites(f), f.description].filter(Boolean).join(". ")}</p>
                    </div>
                  ))}
                </div>
              )}
              {carte.length === 0 && s.carte.formules.length === 0 && <div className="fd-empty"><b className="pc-vide-titre">La carte arrive bientôt</b><p>Le restaurant n’a pas encore publié sa carte. Contactez-le pour la connaître.</p></div>}
              {carte.map((c) => (
                <div key={c.id}>
                  <h3 className="mt-categorie">{c.nom}</h3>
                  {c.plats.map((x) => (
                    <div className={`fd-dish${x.commandable ? "" : " is-out"}`} key={x.id}>
                      <div className="fd-dish-main">
                        <div className="fd-dish-name">{x.nom}</div>
                        {x.description && <div className="fd-dish-desc">{x.description}</div>}
                        {x.message && <div className="fd-note"><Info aria-hidden="true" /><span>{x.message}</span></div>}
                        <span className="fd-dish-price">{montant(x.prix.surPlace, monnaie)}</span>
                      </div>
                      <div className="fd-dish-media"><Photo plat={x} classe="fd-dish-photo" />{!x.commandable && <span className="fd-tag">Indisponible</span>}</div>
                    </div>
                  ))}
                </div>
              ))}
              <p className="fd-caption pc-m0">Pour une allergie, prévenez l’équipe : elle connaît les allergènes de chaque plat.</p>
            </section>
          )}

          {a("horaires") && (
            <section id="horaires" className="mt-bloc-site" aria-labelledby="t-horaires">
              <h2 className="fd-section-title" id="t-horaires">Horaires</h2>
              {s.horaires.every((h) => h.ferme) && <p className="pc-doux pc-m0">Les horaires ne sont pas encore indiqués. Appelez le restaurant.</p>}
              <div>
                {s.horaires.map((h) => (
                  <div className="fd-row" key={h.jour}>
                    <div className="fd-row-main"><div className="fd-row-title">{majuscule(h.nom)}</div></div>
                    <div className="fd-row-end">{h.ferme ? <span className="fd-tag">Fermé</span> : h.services.map(service).join(" et ")}</div>
                  </div>
                ))}
              </div>
              {s.fermetures.length > 0 && (
                <div>
                  <h3 className="mt-categorie">Fermetures à venir</h3>
                  {s.fermetures.map((f, i) => (
                    <div className="fd-row pc-info" key={i}><span className="fd-badge fd-badge--sm" data-pastel={2} aria-hidden="true"><CalendarX className="fd-icon" /></span>
                      <div className="fd-row-main"><div className="fd-row-title">{f.du === f.au ? jourFr(f.du) : `Du ${jourFr(f.du)} au ${jourFr(f.au)}`}</div>{f.raison && <div className="fd-row-sub">{f.raison}</div>}</div></div>
                  ))}
                </div>
              )}
            </section>
          )}

          {a("histoire") && s.histoire && (
            <section id="histoire" className="mt-bloc-site" aria-labelledby="t-histoire">
              <h2 className="fd-section-title" id="t-histoire">Notre histoire</h2>
              {s.histoire.split(/\n{2,}/).map((t, i) => <p className="mt-texte" key={i}>{t}</p>)}
            </section>
          )}

          {a("equipe") && s.equipe.length > 0 && (
            <section id="equipe" className="mt-bloc-site" aria-labelledby="t-equipe">
              <h2 className="fd-section-title" id="t-equipe">L’équipe</h2>
              <div className="mt-equipe">
                {s.equipe.map((m, i) => (
                  <div className="mt-membre" key={i}>
                    {m.photo ? <img className="mt-membre-photo" src={adressePhoto(m.photo)} alt={m.nom} loading="lazy" /> : <span className="fd-avatar mt-membre-photo" aria-hidden="true">{initiales(m.nom)}</span>}
                    <b>{m.nom}</b>{m.role && <span className="pc-doux">{m.role}</span>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {a("photos") && s.photos.length > 0 && (
            <section id="photos" className="mt-bloc-site" aria-labelledby="t-photos">
              <h2 className="fd-section-title" id="t-photos">Photos</h2>
              <div className="mt-photos">
                {s.photos.map((x, i) => <figure className="mt-photo" key={i}><img src={adressePhoto(x.url)} alt={x.legende ?? `Photo de ${r.nom}`} loading="lazy" />{x.legende && <figcaption>{x.legende}</figcaption>}</figure>)}
              </div>
            </section>
          )}

          {a("contact") && (
            <section id="contact" className="mt-bloc-site" aria-labelledby="t-contact">
              <h2 className="fd-section-title" id="t-contact">Contact</h2>
              <div>
                {adresse && <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={3} aria-hidden="true"><MapPin className="fd-icon" /></span><div className="fd-row-main"><div className="fd-row-sub">Adresse</div><div className="fd-row-title"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.nom}, ${adresse}`)}`}>{adresse}</a></div></div></div>}
                {r.telephone && <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={4} aria-hidden="true"><Phone className="fd-icon" /></span><div className="fd-row-main"><div className="fd-row-sub">Téléphone</div><div className="fd-row-title"><a href={`tel:${r.telephone.replace(/[^+\d]/g, "")}`}>{r.telephone}</a></div></div></div>}
                {r.email && <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={5} aria-hidden="true"><Mail className="fd-icon" /></span><div className="fd-row-main"><div className="fd-row-sub">E-mail</div><div className="fd-row-title"><a href={`mailto:${r.email}`}>{r.email}</a></div></div></div>}
                {!adresse && !r.telephone && !r.email && <p className="pc-doux pc-m0">Le restaurant n’a pas encore indiqué ses coordonnées.</p>}
              </div>
              {(s.liens.reserver || s.liens.commander) && (
                <div className="mt-actions">
                  {s.liens.reserver && <a className="fd-btn fd-btn--inline" href={s.liens.reserver}><CalendarDays className="fd-icon" aria-hidden="true" />Réserver une table</a>}
                  {s.liens.commander && <a className="fd-btn fd-btn--inline fd-btn--secondary" href={s.liens.commander}><Utensils className="fd-icon" aria-hidden="true" />Commander en ligne</a>}
                </div>
              )}
            </section>
          )}
          <Propulse />
        </div>
      </main>
    </div>
  );
}
