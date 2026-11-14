/**
 * Les règles du Site du restaurant (A13), sans base de données : l'identifiant lisible, les horaires lisibles, les annonces en cours,
 * les titres et descriptions, et l'objet JSON-LD de type restaurant que lisent les moteurs de recherche.
 * Les horaires, la carte et les fermetures ne sont jamais saisis ici : ils viennent de Feedy (règle A13-R1), on ne fait que les mettre en forme.
 */
import type { Fermeture, Horaires } from "@feedy/core";

export const PAGES = ["accueil", "carte", "horaires", "contact", "histoire", "equipe", "photos"] as const;
const RESERVES = new Set(["admin", "api", "www", "app", "feedy", "site", "sites", "borne", "hotel", "livraison", "suivi", "pretes", "etablissements", "connexion", "inscription", "aide", "support", "mail", "static", "assets"]);
const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const JOURS_SCHEMA = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Ce qu'on fait d'un nom pour en faire un identifiant lisible : « Le Comptoir des Halles » devient « le-comptoir-des-halles ». */
export const versSlug = (nom: string): string => nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
/** Dit ce qui ne va pas dans un identifiant, ou rien. 3 à 40 signes : lettres minuscules, chiffres et tirets, ni en début ni en fin ; pas un mot réservé. */
export function verifierSlug(s: string): string | null {
  if (s.length < 3 || s.length > 40) return "L'adresse du site fait entre 3 et 40 signes.";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s)) return "L'adresse du site ne contient que des lettres minuscules sans accent, des chiffres et des tirets, jamais au début ni à la fin.";
  if (RESERVES.has(s)) return "Cette adresse est réservée. Choisissez-en une autre.";
  return null;
}
export function verifierDomaine(d: string): string | null {
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(d) ? null : "Ce nom de domaine n'est pas valide. Écrivez-le sans « https:// », par exemple « lecomptoir.be ».";
}
/** Une photo ou un logo : un fichier déjà déposé dans Feedy (adresse qui commence par « / ») ou une adresse https. */
export function verifierUrlFichier(u: string): string | null {
  return u.length <= 500 && (/^https:\/\/[^\s]+$/.test(u) || /^\/(?!\/)[^\s]+$/.test(u)) ? null : "Une photo est l'adresse d'un fichier déjà déposé dans Feedy, ou une adresse commençant par https://.";
}

export interface ReglagesSite {
  slug?: string | null; actif?: boolean; domaine?: string | null; logo?: string | null; presentation?: string; histoire?: string; cuisine?: string | null;
  equipe?: { nom: string; role?: string; photo?: string }[]; photos?: { url: string; legende?: string }[]; pages?: string[]; langues?: string[]; traductions?: Record<string, { presentation?: string; histoire?: string; description?: string }>;
}
/** Dit ce qui ne va pas dans les réglages du site qu'on enregistre, ou rien. */
export function verifierReglagesSite(m: ReglagesSite): string | null {
  if (m.slug) { const s = verifierSlug(m.slug); if (s) return s; }
  if (m.domaine) { const s = verifierDomaine(m.domaine); if (s) return s; }
  if (m.logo) { const s = verifierUrlFichier(m.logo); if (s) return s; }
  if (m.presentation !== undefined && m.presentation.length > 3000) return "La présentation fait 3 000 signes au plus.";
  if (m.histoire !== undefined && m.histoire.length > 5000) return "L'histoire du lieu fait 5 000 signes au plus.";
  if (m.cuisine && m.cuisine.length > 80) return "Le type de cuisine fait 80 signes au plus.";
  if (m.equipe) { if (m.equipe.length > 30) return "L'équipe compte 30 personnes au plus."; for (const p of m.equipe) { if (!p.nom?.trim()) return "Chaque personne de l'équipe a un nom."; if (p.photo) { const s = verifierUrlFichier(p.photo); if (s) return s; } } }
  if (m.photos) { if (m.photos.length > 30) return "Le site montre 30 photos au plus."; for (const p of m.photos) { const s = verifierUrlFichier(p.url ?? ""); if (s) return s; } }
  if (m.pages && m.pages.some((p) => !(PAGES as readonly string[]).includes(p))) return `Les pages possibles sont : ${PAGES.join(", ")}.`;
  if (m.langues && (m.langues.length > 10 || m.langues.some((l) => !/^[a-z]{2}$/.test(l)))) return "Une langue s'écrit avec deux lettres, par exemple « en ».";
  if (m.traductions && Object.keys(m.traductions).some((l) => !/^[a-z]{2}$/.test(l))) return "Une langue s'écrit avec deux lettres, par exemple « en ».";
  return null;
}

export interface Service { de: string; a: string }
/** Les horaires de Feedy, jour par jour, lundi d'abord, prêts à afficher. Un jour sans service est fermé. */
export function horairesLisibles(h: Horaires | undefined): { jour: number; nom: string; ferme: boolean; services: Service[] }[] {
  return JOURS.map((nom, i) => { const services = (h?.[String(i + 1)] ?? []).map(([de, a]) => ({ de, a })); return { jour: i + 1, nom, ferme: !services.length, services }; });
}
/** Les fermetures qui ne sont pas finies : celles d'aujourd'hui et à venir, de la plus proche à la plus lointaine. */
export function fermeturesAVenir(f: Fermeture[] | undefined, aujourdhui: string): Fermeture[] {
  return (f ?? []).filter((x) => x.au >= aujourdhui).sort((a, b) => a.du.localeCompare(b.du));
}
export interface AnnonceLue { id: string; sorte: "fermeture" | "soiree" | "menu" | "info"; titre: string; texte: string; debut: string | null; fin: string | null }
/** Les annonces à montrer aujourd'hui : commencées (ou sans début) et pas finies (ou sans fin), les plus récentes d'abord. */
export function annoncesActives<T extends AnnonceLue>(a: T[], aujourdhui: string): T[] {
  return a.filter((x) => (!x.debut || x.debut <= aujourdhui) && (!x.fin || x.fin >= aujourdhui));
}

export interface SectionCarte { nom: string; plats: { nom: string; description: string; prix: number }[] }
/** La carte en sections, dans l'ordre des catégories ; les plats sans catégorie viennent à la fin. */
export function sectionsDeCarte(categories: { id: string; nom: string }[], plats: { categorieId: string | null; nom: string; description: string; prix: { surPlace: number } }[]): SectionCarte[] {
  const vue = (p: (typeof plats)[number]) => ({ nom: p.nom, description: p.description, prix: p.prix.surPlace });
  const sections = categories.map((c) => ({ nom: c.nom, plats: plats.filter((p) => p.categorieId === c.id).map(vue) }));
  const autres = plats.filter((p) => !categories.some((c) => c.id === p.categorieId)).map(vue);
  return [...sections, ...(autres.length ? [{ nom: "La carte", plats: autres }] : [])].filter((s) => s.plats.length);
}

/** Le titre et la description de la page, pour l'onglet et pour les moteurs de recherche (A13-F7). */
export function referencement(o: { nom: string; ville: string | null; presentation: string; cuisine: string | null }): { titre: string; description: string } {
  const lieu = o.ville ? ` à ${o.ville}` : "";
  const brut = o.presentation.trim().replace(/\s+/g, " ") || `${o.nom}, ${o.cuisine?.trim() || "restaurant"}${lieu} : la carte, les horaires, pour réserver ou commander.`;
  return { titre: `${o.nom}${o.ville ? `, ${o.ville}` : ""}`, description: brut.length > 160 ? `${brut.slice(0, 157).trimEnd()}…` : brut };
}

const prixEcrit = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
/**
 * L'objet JSON-LD de type restaurant que lisent les moteurs de recherche : nom, adresse, horaires, téléphone, carte. Ne contient que ce que Feedy sait : un champ inconnu est omis, jamais inventé.
 * Les horaires viennent de l'établissement ; les fermetures à venir y sont ajoutées comme des périodes fermées.
 */
export function donneesRestaurant(o: {
  nom: string; description: string; url: string | null; adresse: string | null; codePostal: string | null; ville: string | null; pays: string; telephone: string | null; email: string | null;
  image: string | null; cuisine: string | null; horaires: Horaires | undefined; fermetures: Fermeture[]; carte: SectionCarte[]; monnaie: string; reserver: string | null;
}): Record<string, unknown> {
  // un même horaire partagé par plusieurs jours ne fait qu'une entrée
  const parHoraire = new Map<string, { jours: string[]; opens: string; closes: string }>();
  for (const [i, nom] of JOURS_SCHEMA.entries()) for (const [de, a] of o.horaires?.[String(i + 1)] ?? []) {
    const cle = `${de}-${a}`, x = parHoraire.get(cle) ?? { jours: [], opens: de, closes: a };
    x.jours.push(nom); parHoraire.set(cle, x);
  }
  const horaires = [...parHoraire.values()].map((x) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: x.jours, opens: x.opens, closes: x.closes }));
  const fermees = o.fermetures.map((f) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: JOURS_SCHEMA, opens: "00:00", closes: "00:00", validFrom: f.du, validThrough: f.au }));
  const adresse = o.adresse || o.codePostal || o.ville ? { "@type": "PostalAddress", ...(o.adresse && { streetAddress: o.adresse }), ...(o.codePostal && { postalCode: o.codePostal }), ...(o.ville && { addressLocality: o.ville }), addressCountry: o.pays } : null;
  return {
    "@context": "https://schema.org", "@type": "Restaurant", name: o.nom, description: o.description,
    ...(o.url && { url: o.url }), ...(adresse && { address: adresse }), ...(o.telephone && { telephone: o.telephone }), ...(o.email && { email: o.email }), ...(o.image && { image: o.image }), ...(o.cuisine && { servesCuisine: o.cuisine }),
    ...(horaires.length || fermees.length ? { openingHoursSpecification: [...horaires, ...fermees] } : {}),
    ...(o.carte.length && { hasMenu: { "@type": "Menu", hasMenuSection: o.carte.map((s) => ({ "@type": "MenuSection", name: s.nom,
      hasMenuItem: s.plats.map((p) => ({ "@type": "MenuItem", name: p.nom, ...(p.description && { description: p.description }), offers: { "@type": "Offer", price: prixEcrit(p.prix), priceCurrency: o.monnaie } })) })) } }),
    acceptsReservations: o.reserver ?? false,
  };
}
